import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useActivities, useAttendance } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { PageHeader } from "../components/PageHeader";
import { Segmented } from "../components/Segmented";
import { InvalidRowsWarning } from "../components/InvalidRowsWarning";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { ActivityForm } from "./ActivityForm";
import styles from "./ActivitiesPage.module.css";
import { myStatusByActivity, statusOf } from "../home/homeModel";
import { computeEndTimeIso, isUpcoming } from "./dateTime";
import { canManageActivities } from "./permissions";

type Tab = "upcoming" | "past";

/** 活動日一覧。各行から活動詳細画面(出欠・器具の準備状況)へ遷移する。 */
export function ActivitiesPage() {
  const { t, formatDateTime } = useI18n();
  const { user } = useAuth();
  const activitiesQuery = useActivities();
  const attendanceQuery = useAttendance();
  const { activeUsers, isPending: usersPending } = useUserDirectory();

  const [tab, setTab] = useState<Tab>("upcoming");
  const [showCreateModal, setShowCreateModal] = useState(false);

  // 削除(is_active=FALSE)された活動は一覧からは常に除く。
  const activeActivities = useMemo(
    () => (activitiesQuery.data?.data ?? []).filter((activity) => activity.is_active),
    [activitiesQuery.data],
  );

  const visibleActivities = useMemo(() => {
    const now = new Date();
    return activeActivities
      .filter((activity) =>
        tab === "upcoming"
          ? isUpcoming(activity.starts_at, activity.duration_min, now)
          : !isUpcoming(activity.starts_at, activity.duration_min, now),
      )
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }, [activeActivities, tab]);

  // 活動別の出席予定人数(CLAUDE.md §3: キャッシュ済みデータをクライアント側で集計)。
  const attendingCountByActivityId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of attendanceQuery.data?.data ?? []) {
      if (row.status !== "attending") continue;
      counts.set(row.activity_id, (counts.get(row.activity_id) ?? 0) + 1);
    }
    return counts;
  }, [attendanceQuery.data]);

  const myStatus = useMemo(
    () => myStatusByActivity(attendanceQuery.data?.data ?? [], user?.discord_user_id ?? ""),
    [attendanceQuery.data, user],
  );

  // 月ごとに分ける(今後は近い月から、過去は新しい月から)。
  const monthGroups = useMemo(() => {
    const ordered = tab === "past" ? [...visibleActivities].reverse() : visibleActivities;
    const groups: { key: string; activities: typeof ordered }[] = [];
    for (const activity of ordered) {
      const key = activity.starts_at.slice(0, 7);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.activities.push(activity);
      else groups.push({ key, activities: [activity] });
    }
    return groups;
  }, [visibleActivities, tab]);

  if (activitiesQuery.isPending || attendanceQuery.isPending || usersPending) {
    return <p>{t("common.loading")}</p>;
  }

  if (!user) {
    return null;
  }

  const canManage = canManageActivities(user);

  const thisYear = new Date().getFullYear();

  return (
    <>
      <main className={styles.main}>
        <PageHeader
          title={t("nav.activities")}
          action={
            canManage ? (
              <Button variant="cta" onClick={() => setShowCreateModal(true)}>
                {t("activities.addButton")}
              </Button>
            ) : undefined
          }
        />
        {activitiesQuery.data && <InvalidRowsWarning invalidRows={activitiesQuery.data.invalid_rows} />}

        <Segmented
          ariaLabel={t("nav.activities")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "upcoming", label: t("activities.tabUpcoming") },
            { value: "past", label: t("activities.tabPast") },
          ]}
        />

        {visibleActivities.length === 0 ? (
          <p className={styles.empty}>{t("activities.emptyList")}</p>
        ) : (
          monthGroups.map((group) => {
            const [year, month] = group.key.split("-").map(Number);
            return (
              <section key={group.key}>
                <h2 className={styles.month}>
                  {year === thisYear
                    ? t("activities.monthLabel", { month })
                    : t("activities.monthLabelWithYear", { year, month })}
                </h2>
                <ul className={styles.list}>
                  {group.activities.map((activity) => {
                    const status = statusOf(myStatus, activity.activity_id);
                    const upcoming = tab === "upcoming";
                    return (
                      <li key={activity.activity_id}>
                        <Link to={`/activities/${activity.activity_id}`} className={styles.row}>
                          <div className={styles.dateBlock}>
                            <span className={styles.day}>{Number(activity.starts_at.slice(8, 10))}</span>
                            <span className={styles.weekday}>
                              {formatDateTime(activity.starts_at, { weekday: "short" })}
                            </span>
                          </div>
                          <div className={styles.body}>
                            <span className={styles.title}>{activity.title}</span>
                            <span className={styles.time}>
                              {formatDateTime(activity.starts_at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
                              {"–"}
                              {formatDateTime(computeEndTimeIso(activity.starts_at, activity.duration_min), {
                                hour: "2-digit",
                                minute: "2-digit",
                                hourCycle: "h23",
                              })}
                              {" ・ "}
                              {t("activities.tallyAttending")}
                              {attendingCountByActivityId.get(activity.activity_id) ?? 0}
                            </span>
                          </div>
                          {(upcoming || status !== "undecided") && (
                            <span
                              className={`${styles.status} ${
                                status === "attending" ? styles.statusYes : status === "absent" ? styles.statusNo : styles.statusTodo
                              }`}
                            >
                              {status === "attending"
                                ? t("home.answerAttend")
                                : status === "absent"
                                  ? t("home.answerAbsent")
                                  : t("activities.tallyUndecided")}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })
        )}
      </main>

      {showCreateModal && (
        <Modal title={t("activities.modalAddTitle")} onClose={() => setShowCreateModal(false)}>
          <ActivityForm
            mode="create"
            currentUserId={user.discord_user_id}
            activeUsers={activeUsers}
            onDone={() => setShowCreateModal(false)}
          />
        </Modal>
      )}
    </>
  );
}
