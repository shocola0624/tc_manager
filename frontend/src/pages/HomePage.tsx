import { useMemo } from "react";
import { useActivities, useCurrentWindowAttendance, useTasks } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { ActivityList } from "../home/ActivityList";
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

  const activities = useMemo(() => activitiesQuery.data?.data ?? [], [activitiesQuery.data]);
  const upcoming = useMemo(() => upcomingActivities(activities, new Date()), [activities]);
  const statusByActivity = useMemo(
    () => myStatusByActivity(attendanceQuery.data?.data ?? [], user?.discord_user_id ?? ""),
    [attendanceQuery.data, user],
  );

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
        <ActivityList upcoming={upcoming} statusByActivity={statusByActivity} />
        <MyTasks tasks={myTasks} />
      </div>
    </main>
  );
}
