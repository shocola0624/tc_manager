import {
  collectSyncTargets,
  computeEventIdWritebacks,
  executeCalendarSync,
  planCalendarSync,
} from "./calendarSync";
import {
  fetchActivities,
  fetchAssignees,
  fetchReminderLog,
  fetchTasks,
  makeQuery,
  recordSentReminders,
  writeEventIds,
  type Query,
} from "./db";
import { getAccessToken, parseServiceAccountJson } from "./googleAuth";
import { deleteEvent, insertEvent, listEvents, updateEvent } from "./googleCalendar";
import { postChannelMessage, sendDirectMessage } from "./discord";
import { computeReminderJobs, dispatchReminders, type ReminderDeps } from "./reminders";
import type { Env, Visibility } from "./types";

const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
/** 1回の Cron 実行で行うカレンダー書き込みの上限(Workers のサブリクエスト上限対策。
 * 超えた分は次回に回る。calendarSync.ts の executeCalendarSync 参照)。 */
const MAX_CALENDAR_WRITES_PER_RUN = 30;

function channelIdFor(env: Env): (visibility: Visibility) => string {
  const byVisibility: Record<Visibility, string> = {
    admin: env.DISCORD_TASK_CHANNEL_ADMIN_ID,
    officer: env.DISCORD_TASK_CHANNEL_OFFICER_ID,
    member: env.DISCORD_TASK_CHANNEL_MEMBER_ID,
  };
  return (visibility) => byVisibility[visibility];
}

/**
 * 毎時0分に起動する Cron ハンドラ(wrangler.toml の triggers.crons)。
 *
 * リマインド配信 → Googleカレンダー同期の順に実行する。片方が失敗してももう片方は
 * 実行する(カレンダー側の設定不備でリマインドが止まらないように)。
 * データは Postgres(アプリの正)から読む。
 */
export default {
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(run(env));
  },
} satisfies ExportedHandler<Env>;

export async function run(env: Env, query: Query = makeQuery(env)): Promise<void> {
  let failed = false;
  try {
    await runReminders(env, query);
  } catch (error) {
    failed = true;
    console.error(`reminders: aborted: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (!env.GOOGLE_CALENDAR_ID) {
    console.log("calendar sync: skipped (GOOGLE_CALENDAR_ID is not set)");
  } else {
    try {
      await runCalendarSync(env, env.GOOGLE_CALENDAR_ID, query);
    } catch (error) {
      failed = true;
      console.error(`calendar sync: aborted: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // 握りつぶさず Cron の実行自体を失敗として記録する(Workers のダッシュボードで確認できる)。
  if (failed) throw new Error("scheduled run finished with errors (see logs above)");
}

/**
 * 1. 期限を過ぎていてまだ送っていないリマインドを洗い出す(reminders.ts、冪等)
 * 2. 1件ずつ送信する(DMが失敗してもチャンネル投稿は続ける)
 * 3. 成功した分だけ reminder_log にまとめて記録する(1回の SQL。二重送信は主キーが弾く)
 */
async function runReminders(env: Env, query: Query): Promise<void> {
  const [tasks, assignees, reminderLog] = await Promise.all([
    fetchTasks(query),
    fetchAssignees(query),
    fetchReminderLog(query),
  ]);

  const now = new Date();
  const jobs = computeReminderJobs({ tasks, assignees, reminderLog, now });
  console.log(`reminders: ${jobs.length} job(s) due`);
  if (jobs.length === 0) return;

  const deps: ReminderDeps = {
    postChannelMessage: (channelId, content) => postChannelMessage(env.DISCORD_BOT_TOKEN, channelId, content),
    sendDirectMessage: (memberId, content) => sendDirectMessage(env.DISCORD_BOT_TOKEN, memberId, content),
    channelIdFor: channelIdFor(env),
  };

  const { sent, failures } = await dispatchReminders(jobs, deps, now);

  for (const failure of failures) {
    // 失敗は握りつぶさずログに残し、reminder_log には書かない(次回実行で再試行される)。
    console.error(
      `reminder failed: task=${failure.job.task.task_id} offset=${failure.job.offsetKey} channel=${failure.job.channel} member=${failure.job.memberId}: ${failure.error}`,
    );
  }

  await recordSentReminders(query, sent);
  console.log(`reminders: sent=${sent.length} failed=${failures.length}`);
}

/**
 * Googleカレンダーへの一方向同期(calendarSync.ts)。
 *
 * 1. カレンダー上の既存イベントを1回で取得する
 * 2. activities / tasks から目標状態を作り、差分だけ insert/update/delete する
 * 3. google_event_id が未記入・不一致の行に、まとめて書き戻す(種類ごとに1回の SQL)
 */
async function runCalendarSync(env: Env, calendarId: string, query: Query): Promise<void> {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not set (required when GOOGLE_CALENDAR_ID is set)");
  }
  const accessToken = await getAccessToken(parseServiceAccountJson(env.GOOGLE_SERVICE_ACCOUNT_JSON), [
    CALENDAR_SCOPE,
  ]);
  const [activities, tasks] = await Promise.all([fetchActivities(query), fetchTasks(query)]);
  const targets = collectSyncTargets({ activities, tasks });

  const existing = await listEvents(accessToken, calendarId);
  const operations = planCalendarSync(targets, existing);
  const { succeeded, failures, deferred } = await executeCalendarSync(
    operations,
    {
      insertEvent: (event) => insertEvent(accessToken, calendarId, event),
      updateEvent: (event) => updateEvent(accessToken, calendarId, event),
      deleteEvent: (eventId) => deleteEvent(accessToken, calendarId, eventId),
    },
    MAX_CALENDAR_WRITES_PER_RUN,
  );

  for (const failure of failures) {
    const op = failure.operation;
    const label = op.kind === "delete" ? op.eventId : `${op.target.source}=${op.target.sourceId}`;
    // 失敗は reminder と同じくログに残し、次回の差分計算で自然に再試行される。
    console.error(`calendar sync failed: ${op.kind} ${label}: ${failure.error}`);
  }

  const writebacks = computeEventIdWritebacks(targets, existing, succeeded);
  await writeEventIds(query, writebacks);

  console.log(
    `calendar sync: ops=${operations.length} succeeded=${succeeded.length} failed=${failures.length} deferred=${deferred} writebacks=${writebacks.length}`,
  );
}
