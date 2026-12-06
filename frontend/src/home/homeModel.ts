import { isUpcoming } from "../activities/dateTime";
import type { Activity, Attendance, AttendanceStatus, Task } from "../api/types";
import { hasDeadline, isTaskOverdue, type DatedTask } from "../tasks/overdue";
import { getMonthGrid, jstDateKeyFromIso, type MonthCursor } from "../calendar/monthGrid";

/** 月カレンダーに並べる日。月をまたぐ最終週が丸ごと翌月なら、その週は省く(5週で足りる月を6週にしない)。 */
export function monthRows(cursor: MonthCursor): Date[] {
  const first = new Date(cursor.year, cursor.month, 1);
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const weeks = Math.ceil((first.getDay() + daysInMonth) / 7);
  return getMonthGrid(cursor).slice(0, weeks * 7);
}

/** 有効な活動を日付キー(YYYY-MM-DD, JST)ごとにまとめる。同じ日は開始時刻順。 */
export function groupActivitiesByDate(activities: Activity[]): Map<string, Activity[]> {
  const map = new Map<string, Activity[]>();
  for (const activity of [...activities].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    if (!activity.is_active) continue;
    const key = jstDateKeyFromIso(activity.starts_at);
    map.set(key, [...(map.get(key) ?? []), activity]);
  }
  return map;
}

/** これから(開催中を含む)の有効な活動を、開始が近い順に返す。 */
export function upcomingActivities(activities: Activity[], now: Date): Activity[] {
  return activities
    .filter((activity) => activity.is_active && isUpcoming(activity.starts_at, activity.duration_min, now))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

/** 自分の出欠を activity_id で引けるようにする。行が無ければ呼び出し側で未回答として扱う。 */
export function myStatusByActivity(rows: Attendance[], userId: string): Map<string, AttendanceStatus> {
  const map = new Map<string, AttendanceStatus>();
  for (const row of rows) {
    if (row.discord_user_id === userId) map.set(row.activity_id, row.status);
  }
  return map;
}

export function statusOf(map: Map<string, AttendanceStatus>, activityId: string): AttendanceStatus {
  return map.get(activityId) ?? "undecided";
}

export function countUnanswered(upcoming: Activity[], map: Map<string, AttendanceStatus>): number {
  return upcoming.filter((activity) => statusOf(map, activity.activity_id) === "undecided").length;
}

/** 自分が担当の未完了タスク(期限が近い順)。ホームの一覧とナビのバッジが同じ数え方になるよう、ここに一本化する。 */
export function myOpenTasks(tasks: Task[], userId: string): DatedTask[] {
  return tasks
    .filter(hasDeadline)
    .filter(
      (task) =>
        task.is_active &&
        task.status !== "done" &&
        task.assignees.some((assignee) => assignee.member_id === userId),
    )
    .sort((a, b) => a.due_at.localeCompare(b.due_at));
}

export interface NavBadges {
  unanswered: number;
  openTasks: number;
  hasOverdueTask: boolean;
}

export function computeNavBadges(
  activities: Activity[],
  attendance: Attendance[],
  tasks: Task[],
  userId: string,
  now: Date,
): NavBadges {
  const mine = myOpenTasks(tasks, userId);
  return {
    unanswered: countUnanswered(upcomingActivities(activities, now), myStatusByActivity(attendance, userId)),
    openTasks: mine.length,
    hasOverdueTask: mine.some((task) => isTaskOverdue(task, now)),
  };
}
