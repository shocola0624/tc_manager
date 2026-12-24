import { useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useActivities, useAttendance, useAttendanceCheck, useSaveAttendanceCheck } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { buildCheckRows } from "./attendanceCheckModel";
import styles from "./AttendanceCheckPage.module.css";

/**
 * 活動中の出欠確認。出欠係は決めず、時間中ならログイン中の誰でも使える。
 * 出席予定の人は最初から「来た」。行全体を押して切り替え、来なかった人・予定外の参加者だけ直す。
 */
export function AttendanceCheckPage() {
  const { activityId } = useParams<{ activityId: string }>();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const activitiesQuery = useActivities();
  const attendanceQuery = useAttendance();
  const checkQuery = useAttendanceCheck(activityId);
  const save = useSaveAttendanceCheck();
  const { activeUsers } = useUserDirectory();

  const [extra, setExtra] = useState<ReadonlySet<string>>(new Set());
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [adding, setAdding] = useState(false);

  const activity = (activitiesQuery.data?.data ?? []).find((a) => a.activity_id === activityId);
  const rsvps = useMemo(
    () => (attendanceQuery.data?.data ?? []).filter((r) => r.activity_id === activityId),
    [attendanceQuery.data, activityId],
  );
  const rows = useMemo(
    () => buildCheckRows(activeUsers, rsvps, checkQuery.data?.data ?? [], extra, overrides),
    [activeUsers, rsvps, checkQuery.data, extra, overrides],
  );

  if (activitiesQuery.isPending || attendanceQuery.isPending || checkQuery.isPending || !user) {
    return <p>{t("common.loading")}</p>;
  }
  if (!activity) return <Navigate to="/activities" replace />;

  const detailPath = `/activities/${activity.activity_id}`;
  if (!checkQuery.data?.open) {
    return (
      <>
        <DetailHeader label={activity.title} fallbackTo={detailPath} />
        <main><p>{t("attendanceCheck.closed")}</p></main>
      </>
    );
  }

  const shown = new Set(rows.map((r) => r.user.discord_user_id));
  const candidates = activeUsers.filter((u) => !shown.has(u.discord_user_id));
  const presentCount = rows.filter((r) => r.present).length;

  function toggle(id: string, present: boolean) {
    setOverrides((prev) => new Map(prev).set(id, !present));
  }

  function handleSave() {
    if (!activity) return;
    save.mutate(
      { activityId: activity.activity_id, entries: rows.map((r) => ({ discord_user_id: r.user.discord_user_id, present: r.present })) },
      { onSuccess: () => navigate(detailPath) },
    );
  }

  return (
    <>
      <DetailHeader label={activity.title} fallbackTo={detailPath} />
      <main className={styles.col}>
        <h1 className={styles.h1}>
          {t("attendanceCheck.title")}
          <span className={styles.counter}>{presentCount} / {rows.length}</span>
        </h1>
        <ul className={styles.list}>
          {rows.map(({ user: u, present }) => (
            <li key={u.discord_user_id}>
              <button type="button" className={styles.row} aria-pressed={present} onClick={() => toggle(u.discord_user_id, present)}>
                <span className={`${styles.mark} ${present ? styles.markOn : ""}`} aria-hidden="true">{present ? "✓" : ""}</span>
                <span className={styles.who}>
                  <b className={present ? "" : styles.absent}>{u.name}</b>
                  {u.name_kana && <small>{u.name_kana}</small>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {candidates.length > 0 && (
          <button type="button" className={styles.addLink} onClick={() => setAdding(true)}>
            ＋ {t("attendanceCheck.addWalkIn")}
          </button>
        )}
        {save.isError && <p className={styles.error}>{t("attendanceCheck.error")}</p>}
        <Button variant="cta" disabled={save.isPending} onClick={handleSave}>{t("attendanceCheck.save")}</Button>

        {adding && (
          <Modal title={t("attendanceCheck.addWalkIn")} onClose={() => setAdding(false)}>
            <ul className={styles.list}>
              {candidates.map((u) => (
                <li key={u.discord_user_id}>
                  <button
                    type="button"
                    className={styles.row}
                    onClick={() => {
                      setExtra((prev) => new Set(prev).add(u.discord_user_id));
                      setAdding(false);
                    }}
                  >
                    <span className={styles.who}>
                      <b>{u.name}</b>
                      {u.name_kana && <small>{u.name_kana}</small>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Modal>
        )}
      </main>
    </>
  );
}
