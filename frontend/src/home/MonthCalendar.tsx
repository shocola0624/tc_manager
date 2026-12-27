import { useState } from "react";
import { Link } from "react-router-dom";
import type { Activity, AttendanceStatus } from "../api/types";
import { addMonths, dateKey, type MonthCursor } from "../calendar/monthGrid";
import { isUpcoming } from "../activities/dateTime";
import { ChevronLeftIcon, ChevronRightIcon } from "../components/icons";
import { useI18n } from "../i18n/useI18n";
import { groupActivitiesByDate, monthRows, statusOf } from "./homeModel";
import styles from "./MonthCalendar.module.css";

const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const MAX_CHIPS_PER_DAY = 2;

interface MonthCalendarProps {
  activities: Activity[];
  statusByActivity: Map<string, AttendanceStatus>;
}

/** 活動日の月カレンダー。出席=青・未回答=橙・欠席/終了=灰。細かい操作は活動日・カレンダーの画面で行う。 */
export function MonthCalendar({ activities, statusByActivity }: MonthCalendarProps) {
  const { t } = useI18n();
  const [cursor, setCursor] = useState<MonthCursor>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const now = new Date();
  const todayKey = dateKey(now);
  const byDate = groupActivitiesByDate(activities);
  const days = monthRows(cursor);

  function tone(activity: Activity): "yes" | "no" | "todo" | "past" {
    if (!isUpcoming(activity.starts_at, activity.duration_min, now)) return "past";
    const status = statusOf(statusByActivity, activity.activity_id);
    return status === "attending" ? "yes" : status === "absent" ? "no" : "todo";
  }

  return (
    <section className={styles.calendar}>
      <div className={styles.head}>
        <h2 className={styles.month}>{t("home.monthLabel", { year: cursor.year, month: cursor.month + 1 })}</h2>
        <div className={styles.nav}>
          <button type="button" className={styles.navButton} aria-label={t("calendar.prevMonth")} onClick={() => setCursor(addMonths(cursor, -1))}>
            <ChevronLeftIcon className={styles.navIcon} />
          </button>
          <button type="button" className={styles.navButton} aria-label={t("calendar.nextMonth")} onClick={() => setCursor(addMonths(cursor, 1))}>
            <ChevronRightIcon className={styles.navIcon} />
          </button>
        </div>
      </div>
      <div className={styles.weekdays}>
        {WEEKDAY_KEYS.map((key, index) => (
          <span key={key} className={index === 0 ? styles.sun : index === 6 ? styles.sat : undefined}>
            {t(`calendar.weekday.${key}`)}
          </span>
        ))}
      </div>
      <div className={styles.grid}>
        {days.map((day) => {
          const key = dateKey(day);
          const inMonth = day.getMonth() === cursor.month;
          const dayActivities = inMonth ? (byDate.get(key) ?? []) : [];
          return (
            <div key={key} className={`${styles.cell} ${inMonth ? "" : styles.outside}`}>
              <span className={`${styles.day} ${key === todayKey ? styles.today : ""}`}>{day.getDate()}</span>
              {dayActivities.slice(0, MAX_CHIPS_PER_DAY).map((activity) => (
                <Link
                  key={activity.activity_id}
                  to={`/activities/${activity.activity_id}`}
                  className={`${styles.chip} ${styles[tone(activity)]}`}
                  title={activity.title}
                >
                  <span className={styles.dot} aria-hidden="true" />
                  <span className={styles.chipText}>{activity.title}</span>
                </Link>
              ))}
              {dayActivities.length > MAX_CHIPS_PER_DAY && (
                <span className={styles.more}>+{dayActivities.length - MAX_CHIPS_PER_DAY}</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

