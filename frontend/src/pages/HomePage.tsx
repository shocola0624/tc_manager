import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  useCurrentAssignments,
  useCurrentWindowActivities,
  useCurrentWindowAttendance,
  useItems,
  useSetAttendance,
  useTasks,
} from "../api/hooks";
import type { AttendanceStatus, Task } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { isUpcoming } from "../activities/dateTime";
import { isTaskOverdue } from "../tasks/overdue";
import { Button } from "../components/Button";
import { ActivitiesIcon, CalendarGridIcon, ItemsIcon, TasksIcon } from "../components/icons";
import { useI18n } from "../i18n/useI18n";
import styles from "./HomePage.module.css";

/** 各画面へ遷移する1行リスト(アイコン・名前・件数バッジ)。下部タブバーの代わり。 */
function NavList({ openTaskCount, overdueTaskCount }: { openTaskCount: number; overdueTaskCount: number }) {
  const { t } = useI18n();
  const rows = [
    { to: "/activities", Icon: ActivitiesIcon, label: t("nav.activities") },
    { to: "/items", Icon: ItemsIcon, label: t("nav.items") },
    { to: "/tasks", Icon: TasksIcon, label: t("nav.tasks"), badge: openTaskCount, warn: overdueTaskCount > 0 },
    { to: "/calendar", Icon: CalendarGridIcon, label: t("nav.calendar") },
  ];
  return (
    <nav className={styles.navList}>
      {rows.map(({ to, Icon, label, badge, warn }) => (
        <Link key={to} to={to} className={styles.navRow}>
          <Icon className={styles.navRowIcon} />
          <span className={styles.navRowLabel}>{label}</span>
          {badge ? <span className={`${styles.badge} ${warn ? styles.badgeWarn : ""}`}>{badge}</span> : null}
          <span className={styles.navRowChevron} aria-hidden="true">›</span>
        </Link>
      ))}
    </nav>
  );
}

const MAX_HOME_TASKS = 3;

/** 自分が担当の未完了タスク。期限が近い順に最大3件、残りは「他N件」。 */
function MyTasks({ tasks }: { tasks: Task[] }) {
  const { t, formatDateTime } = useI18n();
  const now = new Date();
  return (
    <section className={styles.tasksBlock}>
      <h2 className={styles.sectionLabel}>{t("home.myTasksLabel")}</h2>
      {tasks.length === 0 ? (
        <p className={styles.empty}>{t("home.noTasks")}</p>
      ) : (
        <ul className={styles.taskList}>
          {tasks.slice(0, MAX_HOME_TASKS).map((task) => {
            const overdue = isTaskOverdue(task, now);
            return (
              <li key={task.task_id}>
                <Link to="/tasks" className={styles.taskRow}>
                  <span className={styles.taskTitle}>{task.title}</span>
                  <span className={`${styles.taskDue} ${overdue ? styles.taskDueOverdue : ""}`}>
                    {overdue ? `${t("home.taskOverdue")} ` : ""}
                    {formatDateTime(task.due_at, { month: "numeric", day: "numeric" })}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {tasks.length > MAX_HOME_TASKS && (
        <p className={styles.more}>{t("home.tasksMore", { count: tasks.length - MAX_HOME_TASKS })}</p>
      )}
    </section>
  );
}

/**
 * ログイン直後に開く画面。直近の活動1件についてのみ「出欠を回答したか」
 * 「持っていく器具は何か」を表示する(screen-reference.dc.html 画面1)。
 * 過去の活動や他人の状況はここでは扱わない。
 */
export function HomePage() {
  const { t, formatDateTime } = useI18n();
  const { user } = useAuth();
  // 直近の活動1件しか使わないため、全件取得ではなく軽量版(CLAUDE.md §9)を使う。
  const activitiesQuery = useCurrentWindowActivities();
  const attendanceQuery = useCurrentWindowAttendance();
  const assignmentsQuery = useCurrentAssignments();
  const itemsQuery = useItems();
  const tasksQuery = useTasks();
  const setAttendance = useSetAttendance();

  const [isChangingAnswer, setIsChangingAnswer] = useState(false);

  const nextActivity = useMemo(() => {
    const now = new Date();
    return (activitiesQuery.data?.data ?? [])
      .filter((activity) => activity.is_active && isUpcoming(activity.starts_at, activity.duration_min, now))
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] ?? null;
  }, [activitiesQuery.data]);

  useEffect(() => {
    setIsChangingAnswer(false);
  }, [nextActivity?.activity_id]);

  const myAttendance = useMemo(() => {
    if (!nextActivity || !user) return undefined;
    return (attendanceQuery.data?.data ?? []).find(
      (row) => row.activity_id === nextActivity.activity_id && row.discord_user_id === user.discord_user_id,
    );
  }, [attendanceQuery.data, nextActivity, user]);

  const myItemNames = useMemo(() => {
    if (!nextActivity || !user) return [];
    const itemsById = new Map((itemsQuery.data?.data ?? []).map((item) => [item.item_id, item]));
    return (assignmentsQuery.data ?? [])
      .filter(
        (slot) => slot.activity_id === nextActivity.activity_id && slot.assignee_id === user.discord_user_id,
      )
      .map((slot) => (slot.item_id ? (itemsById.get(slot.item_id)?.name ?? slot.item_id) : (slot.custom_name ?? "")));
  }, [assignmentsQuery.data, itemsQuery.data, nextActivity, user]);

  const myTasks = useMemo(() => {
    if (!user) return [];
    return (tasksQuery.data?.data ?? [])
      .filter(
        (task) =>
          task.is_active &&
          task.status !== "done" &&
          task.assignees.some((assignee) => assignee.member_id === user.discord_user_id),
      )
      .sort((a, b) => a.due_at.localeCompare(b.due_at));
  }, [tasksQuery.data, user]);
  const overdueTaskCount = myTasks.filter((task) => isTaskOverdue(task)).length;

  if (
    activitiesQuery.isPending ||
    attendanceQuery.isPending ||
    assignmentsQuery.isPending ||
    itemsQuery.isPending ||
    !user
  ) {
    return <p>{t("common.loading")}</p>;
  }

  if (!nextActivity) {
    return (
      <main>
        <div className={styles.hero}>
        <p className={styles.heroTagline}>{t("home.heroTagline")}</p>
      </div>
        <p className={styles.empty}>{t("home.noUpcoming")}</p>
        <MyTasks tasks={myTasks} />
        <NavList openTaskCount={myTasks.length} overdueTaskCount={overdueTaskCount} />
      </main>
    );
  }

  function handleSet(status: AttendanceStatus) {
    if (!nextActivity) return;
    setAttendance.mutate(
      { activityId: nextActivity.activity_id, status },
      { onSuccess: () => setIsChangingAnswer(false) },
    );
  }

  const status = myAttendance?.status ?? "undecided";
  const showRsvpButtons = isChangingAnswer || status === "undecided";

  return (
    <main>
      <div className={styles.hero}>
        <p className={styles.heroTagline}>{t("home.heroTagline")}</p>
      </div>
      <div className={styles.card}>
        <div className={styles.cardHeaderRow}>
          <span className={styles.cardLabel}>{t("home.nextActivityLabel")}</span>
          <span className={styles.dateTime}>
            {formatDateTime(nextActivity.starts_at, { month: "numeric", day: "numeric", weekday: "short" })}{" "}
            {formatDateTime(nextActivity.starts_at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
          </span>
        </div>
        {nextActivity.location && <div className={styles.location}>{nextActivity.location}</div>}
        <h1 className={styles.title}>
          <Link to={`/activities/${nextActivity.activity_id}`} className={styles.titleLink}>
            {nextActivity.title}
          </Link>
        </h1>
        {nextActivity.description && <p className={styles.description}>{nextActivity.description}</p>}

        {showRsvpButtons ? (
          <>
            <div className={styles.statusRow}>
              <span className={`${styles.dot} ${styles.dotWarn}`} aria-hidden="true" />
              <span className={styles.statusText}>{t("home.unanswered")}</span>
            </div>
            <div className={styles.actions}>
              <Button variant="primary" disabled={setAttendance.isPending} onClick={() => handleSet("attending")}>
                {t("home.rsvpAttend")}
              </Button>
              <Button variant="secondary" disabled={setAttendance.isPending} onClick={() => handleSet("absent")}>
                {t("home.rsvpAbsent")}
              </Button>
            </div>
          </>
        ) : status === "attending" ? (
          <>
            <div className={styles.statusRow}>
              <span className={`${styles.dot} ${styles.dotPositive}`} aria-hidden="true" />
              <span className={styles.statusText}>{t("home.attendingAnswered")}</span>
            </div>
            {myItemNames.length > 0 && (
              <div className={styles.itemRow}>
                {t("home.yourItem")}: {myItemNames.join("、")}
              </div>
            )}
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => setIsChangingAnswer(true)}>
                {t("home.changeAnswer")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className={styles.statusRow}>
              <span className={`${styles.dot} ${styles.dotMuted}`} aria-hidden="true" />
              <span className={styles.statusText}>{t("home.absentAnswered")}</span>
            </div>
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => setIsChangingAnswer(true)}>
                {t("home.changeAnswer")}
              </Button>
            </div>
          </>
        )}
      </div>

      <MyTasks tasks={myTasks} />
      <NavList openTaskCount={myTasks.length} overdueTaskCount={overdueTaskCount} />
    </main>
  );
}
