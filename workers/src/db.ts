// Postgres(Neon)への読み書き。Workers から TCP 接続はできないため、Neon の HTTP ドライバを使う。
// 呼び出し側は Query 型だけに依存させ、テストでは偽の Query を渡す。
import { neon } from "@neondatabase/serverless";
import type { ActivityRow, AssigneeRow, Env, ReminderLogRow, TaskRow } from "./types";

export type Row = Record<string, unknown>;
/** プレースホルダ($1, $2 ...)つきの SQL を実行し、行の配列を返す。 */
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

/** 複数の SQL(引数なし)を、1つの読み取り専用・REPEATABLE READ のトランザクションで実行する。
 * 途中で書き込みがあっても、全表が同じ時点のものになる(シート上の表同士が食い違わない)。 */
export type SnapshotQuery = (sqls: string[]) => Promise<Row[][]>;

export function makeSnapshot(env: Pick<Env, "DATABASE_URL">): SnapshotQuery {
  const sql = neon(env.DATABASE_URL);
  return (sqls) =>
    sql.transaction((txn) => sqls.map((text) => txn.query(text)), {
      isolationLevel: "RepeatableRead",
      readOnly: true,
    }) as Promise<Row[][]>;
}

export function makeQuery(env: Pick<Env, "DATABASE_URL">): Query {
  const sql = neon(env.DATABASE_URL);
  return (text, params) => sql.query(text, params ?? []) as Promise<Row[]>;
}

/** 日時を、従来どおりの「+09:00 固定の ISO8601」文字列で返す SQL 式。 */
const jst = (column: string) =>
  `to_char(${column} AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI:SS"+09:00"')`;

const str = (value: unknown): string => (value == null ? "" : String(value));
const strOrNull = (value: unknown): string | null => (value == null || value === "" ? null : String(value));

/** リマインドとカレンダー同期の対象になる、期限のあるタスク。期限なし(活動日に紐づくだけ)は対象外。 */
export async function fetchTasks(query: Query): Promise<TaskRow[]> {
  const rows = await query(
    `SELECT task_id, title, description, ${jst("due_at")} AS due_at, status, visibility,
            related_activity_id, reminder_offsets, google_event_id, is_active
       FROM tasks WHERE due_at IS NOT NULL ORDER BY due_at, task_id`,
  );
  return rows.map((r) => ({
    task_id: str(r.task_id),
    title: str(r.title),
    description: str(r.description),
    due_at: str(r.due_at),
    status: r.status as TaskRow["status"],
    visibility: r.visibility as TaskRow["visibility"],
    related_activity_id: strOrNull(r.related_activity_id),
    reminder_offsets: str(r.reminder_offsets),
    google_event_id: strOrNull(r.google_event_id),
    is_active: Boolean(r.is_active),
  }));
}

export async function fetchActivities(query: Query): Promise<ActivityRow[]> {
  const rows = await query(
    `SELECT activity_id, ${jst("starts_at")} AS starts_at, duration_min, location, title, description,
            target_participants, target_note, google_event_id, is_active
       FROM activities ORDER BY starts_at, activity_id`,
  );
  return rows.map((r) => ({
    activity_id: str(r.activity_id),
    starts_at: str(r.starts_at),
    duration_min: Number(r.duration_min),
    location: str(r.location),
    title: str(r.title),
    description: str(r.description),
    target: joinTarget(Boolean(r.target_participants), str(r.target_note)),
    google_event_id: strOrNull(r.google_event_id),
    is_active: Boolean(r.is_active),
  }));
}

/** backend/db/adapters.py の join_target と同じ規則(画面・Discord と同じ「対象者」の見え方)。 */
export function joinTarget(participants: boolean, note: string): string {
  if (!participants) return note;
  return note ? `イベント参加者、${note}` : "イベント参加者";
}

export async function fetchAssignees(query: Query): Promise<AssigneeRow[]> {
  const rows = await query(`SELECT task_id, member_id, label FROM task_assignees ORDER BY id`);
  return rows.map((r) => ({
    task_id: str(r.task_id),
    member_id: strOrNull(r.member_id),
    label: strOrNull(r.label),
  }));
}

export async function fetchReminderLog(query: Query): Promise<ReminderLogRow[]> {
  const rows = await query(
    `SELECT task_id, offset_key, channel, member_id, ${jst("sent_at")} AS sent_at FROM reminder_log`,
  );
  return rows.map((r) => ({
    task_id: str(r.task_id),
    offset_key: str(r.offset_key),
    channel: r.channel as ReminderLogRow["channel"],
    member_id: str(r.member_id),
    sent_at: str(r.sent_at),
  }));
}

/** 送信できたリマインドを1回の SQL で記録する。主キーの重複(二重送信)は DB が無視する。 */
export async function recordSentReminders(query: Query, rows: ReminderLogRow[]): Promise<void> {
  if (rows.length === 0) return;
  await query(
    `INSERT INTO reminder_log (task_id, offset_key, channel, member_id, sent_at)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::timestamptz[])
     ON CONFLICT DO NOTHING`,
    [
      rows.map((r) => r.task_id),
      rows.map((r) => r.offset_key),
      rows.map((r) => r.channel),
      rows.map((r) => r.member_id),
      rows.map((r) => r.sent_at),
    ],
  );
}

export interface EventIdUpdate {
  source: "activity" | "task";
  sourceId: string;
  eventId: string;
}

/** カレンダーに作ったイベントの id を、活動・タスクの行に書き戻す(種類ごとに1回の SQL)。 */
export async function writeEventIds(query: Query, updates: EventIdUpdate[]): Promise<void> {
  const targets = {
    activity: { table: "activities", key: "activity_id" },
    task: { table: "tasks", key: "task_id" },
  } as const;
  for (const source of ["activity", "task"] as const) {
    const group = updates.filter((u) => u.source === source);
    if (group.length === 0) continue;
    const { table, key } = targets[source];
    await query(
      `UPDATE ${table} t SET google_event_id = v.event_id
         FROM unnest($1::text[], $2::text[]) AS v(id, event_id) WHERE t.${key} = v.id`,
      [group.map((u) => u.sourceId), group.map((u) => u.eventId)],
    );
  }
}
