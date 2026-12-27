import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useActivities, useCurrentAssignments, useCurrentWindowAttendance, useItems, useTasks } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { MembersIcon } from "../components/icons";
import { ActivityList, type Gear } from "../home/ActivityList";
import { myOpenTasks, myStatusByActivity, upcomingActivities } from "../home/homeModel";
import { MonthCalendar } from "../home/MonthCalendar";
import { MyTasks } from "../home/MyTasks";
import { useI18n } from "../i18n/useI18n";
import styles from "./HomePage.module.css";

/**
 * ログイン直後に開く画面。今月の活動をカレンダーで見せ、これからの活動には
 * その場で出欠を答えられる。自分のタスク(最大3件)も並べる。
 * 全活動を読むのは月カレンダーのため(出欠は直近の窓だけで足りる。CLAUDE.md §9)。
 */
export function HomePage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const activitiesQuery = useActivities();
  const attendanceQuery = useCurrentWindowAttendance();
  const tasksQuery = useTasks();
  const assignmentsQuery = useCurrentAssignments();
  const itemsQuery = useItems();

  const activities = useMemo(() => activitiesQuery.data?.data ?? [], [activitiesQuery.data]);
  const upcoming = useMemo(() => upcomingActivities(activities, new Date()), [activities]);
  const statusByActivity = useMemo(
    () => myStatusByActivity(attendanceQuery.data?.data ?? [], user?.discord_user_id ?? ""),
    [attendanceQuery.data, user],
  );

  // 自分に割り当てられた持ち物を活動ごとにまとめる(活動の欄にアイコンと名前で出す)
  const myGearByActivity = useMemo(() => {
    const byActivity = new Map<string, Gear[]>();
    if (!user) return byActivity;
    const itemById = new Map((itemsQuery.data?.data ?? []).map((item) => [item.item_id, item]));
    for (const slot of assignmentsQuery.data ?? []) {
      if (slot.assignee_id !== user.discord_user_id) continue;
      const item = slot.item_id ? itemById.get(slot.item_id) : undefined;
      // 一覧にない名前で割り当てた器具は「その他」にする
      const name = slot.item_id ? item?.name : slot.custom_name;
      if (!name) continue;
      const gear: Gear = { name, category: item?.category ?? "other" };
      byActivity.set(slot.activity_id, [...(byActivity.get(slot.activity_id) ?? []), gear]);
    }
    return byActivity;
  }, [assignmentsQuery.data, itemsQuery.data, user]);

  const myTasks = useMemo(
    () => (user ? myOpenTasks(tasksQuery.data?.data ?? [], user.discord_user_id) : []),
    [tasksQuery.data, user],
  );

  if (activitiesQuery.isPending || attendanceQuery.isPending || !user) {
    return <p>{t("common.loading")}</p>;
  }

  return (
    <main className={styles.main}>
      <MonthCalendar activities={activities} statusByActivity={statusByActivity} />
      <div className={styles.side}>
        <ActivityList upcoming={upcoming} statusByActivity={statusByActivity} gearByActivity={myGearByActivity} />
        <MyTasks tasks={myTasks} />
      </div>
      <Link to="/members" className={styles.membersEntry}>
        <MembersIcon className={styles.membersIcon} />
        {t("nav.members")}
      </Link>
    </main>
  );
}
