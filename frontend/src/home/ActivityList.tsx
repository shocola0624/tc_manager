import { useState } from "react";
import { Link } from "react-router-dom";
import type { Activity, AttendanceStatus, Category } from "../api/types";
import { useSetAttendance } from "../api/hooks";
import { dateKey } from "../calendar/monthGrid";
import { CategoryIcon } from "../components/CategoryIcon";
import { ActivitiesIcon } from "../components/icons";
import { useI18n } from "../i18n/useI18n";
import { statusOf } from "./homeModel";
import styles from "./ActivityList.module.css";

const MAX_ROWS = 5;

export interface Gear {
  name: string;
  category: Category;
}

interface ActivityListProps {
  upcoming: Activity[];
  statusByActivity: Map<string, AttendanceStatus>;
  /** 自分に割り当てられた持ち物(活動ID → 一覧) */
  gearByActivity: Map<string, Gear[]>;
}

/** これからの活動。未回答の行は、その場で出席/欠席を答えられる。回答済みは文字だけで、押すと変更できる。 */
export function ActivityList({ upcoming, statusByActivity, gearByActivity }: ActivityListProps) {
  const { t, formatDateTime } = useI18n();
  const setAttendance = useSetAttendance();
  const [changing, setChanging] = useState<Set<string>>(new Set());

  function answer(activityId: string, status: AttendanceStatus) {
    setAttendance.mutate(
      { activityId, status },
      {
        onSuccess: () =>
          setChanging((prev) => {
            const next = new Set(prev);
            next.delete(activityId);
            return next;
          }),
      },
    );
  }

  const rows = upcoming.slice(0, MAX_ROWS);
  return (
    <section className={styles.section}>
      <h2 className={`${styles.heading} ${styles.headingActivity}`}>
        <ActivitiesIcon className={styles.headingIcon} />
        {t("home.activitiesLabel")}
      </h2>
      {rows.length === 0 ? (
        <p className={styles.empty}>{t("home.noActivities")}</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((activity) => {
            const status = statusOf(statusByActivity, activity.activity_id);
            const askNow = status === "undecided" || changing.has(activity.activity_id);
            const day = new Date(activity.starts_at.slice(0, 10) + "T00:00:00");
            const gear = gearByActivity.get(activity.activity_id) ?? [];
            const sameMonthAsToday = dateKey(day).slice(0, 7) === dateKey(new Date()).slice(0, 7);
            return (
              <li key={activity.activity_id} className={styles.row}>
                <div className={styles.dateBlock}>
                  <span className={sameMonthAsToday ? styles.dateDay : styles.dateMonthDay}>
                    {sameMonthAsToday ? day.getDate() : `${day.getMonth() + 1}/${day.getDate()}`}
                  </span>
                  <span className={styles.dateWeekday}>
                    {formatDateTime(activity.starts_at, { weekday: "short" })}
                  </span>
                </div>
                <Link to={`/activities/${activity.activity_id}`} className={styles.body}>
                  <span className={styles.title}>{activity.title}</span>
                  <span className={styles.time}>
                    {formatDateTime(activity.starts_at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
                  </span>
                </Link>
                {askNow ? (
                  <div className={styles.buttons}>
                    <button
                      type="button"
                      className={`${styles.answer} ${styles.answerPrimary}`}
                      disabled={setAttendance.isPending}
                      onClick={() => answer(activity.activity_id, "attending")}
                    >
                      {t("home.answerAttend")}
                    </button>
                    <button
                      type="button"
                      className={styles.answer}
                      disabled={setAttendance.isPending}
                      onClick={() => answer(activity.activity_id, "absent")}
                    >
                      {t("home.answerAbsent")}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`${styles.state} ${status === "attending" ? styles.stateYes : styles.stateNo}`}
                    onClick={() => setChanging((prev) => new Set(prev).add(activity.activity_id))}
                    aria-label={t("home.changeAnswer")}
                  >
                    {status === "attending" ? t("home.answerAttend") : t("home.answerAbsent")}
                  </button>
                )}
                {gear.length > 0 && (
                  <Link to={`/activities/${activity.activity_id}`} className={styles.gear}>
                    {gear.map((g, index) => (
                      <span key={index} className={styles.gearItem}>
                        <CategoryIcon category={g.category} size="chip" />
                        {g.name}
                      </span>
                    ))}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {upcoming.length > MAX_ROWS && (
        <Link to="/activities" className={styles.more}>
          {t("home.activitiesMore", { count: upcoming.length - MAX_ROWS })}
        </Link>
      )}
    </section>
  );
}
