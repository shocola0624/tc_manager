import { useMemo, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { useAttendance, useItems, useSetUserActive, useUsers } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n/useI18n";
import styles from "./Members.module.css";

/** 他の人のプロフィール(読み取り専用)。幹部だけ、在籍状態の行の右に「退会にする/復帰させる」が出る。 */
export function MemberProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const { t } = useI18n();
  const { user } = useAuth();
  const usersQuery = useUsers();
  const attendanceQuery = useAttendance();
  const itemsQuery = useItems();
  const setActive = useSetUserActive();
  const [confirming, setConfirming] = useState(false);

  const member = useMemo(
    () => (usersQuery.data?.data ?? []).find((u) => u.discord_user_id === userId),
    [usersQuery.data, userId],
  );
  const attended = useMemo(
    () => (attendanceQuery.data?.data ?? []).filter((r) => r.discord_user_id === userId && r.status === "attending").length,
    [attendanceQuery.data, userId],
  );
  const itemCount = useMemo(
    () => (itemsQuery.data?.data ?? []).filter((i) => i.owner_id === userId && i.is_active).length,
    [itemsQuery.data, userId],
  );

  if (usersQuery.isPending || !user) return <p>{t("common.loading")}</p>;
  if (!member) return <Navigate to="/members" replace />;

  const canOperate = user.role === "admin" && member.discord_user_id !== user.discord_user_id;
  const leaving = member.is_active;
  const label = leaving ? t("members.leave") : t("members.restore");

  function handleConfirm() {
    if (!member) return;
    setActive.mutate(
      { discordUserId: member.discord_user_id, isActive: !member.is_active },
      { onSuccess: () => setConfirming(false) },
    );
  }

  return (
    <>
      <DetailHeader label={member.is_active ? t("members.title") : t("members.leftTitle")} fallbackTo="/members" />
      <main className={styles.col}>
        <div className={styles.titleBlock}>
          <h1 className={styles.h1}>{member.name}</h1>
          {member.name_kana && <div className={styles.kana}>{member.name_kana}</div>}
        </div>

        <div className={styles.state}>
          <i className={`${styles.dot} ${member.is_active ? "" : styles.dotOff}`} />
          <b>{member.is_active ? t("members.stateActive") : t("members.stateLeft")}</b>
          {canOperate && (
            <button type="button" className={`${styles.opBtn} ${leaving ? "" : styles.opBtnRestore}`} onClick={() => setConfirming(true)}>
              {label}
            </button>
          )}
        </div>

        <dl className={styles.kvs}>
          <div className={styles.kv}>
            <dt>{t("members.grade")}</dt>
            <dd>{member.grade || "—"}</dd>
          </div>
          <div className={styles.kv}>
            <dt>{t("members.role")}</dt>
            <dd>{t(`roles.${member.role}`)}</dd>
          </div>
        </dl>

        <div className={styles.nums}>
          <div>
            <b>{attended}</b>
            <span>{t("members.attended")}</span>
          </div>
          <div>
            <b>{itemCount}</b>
            <span>{t("members.itemCount")}</span>
          </div>
        </div>

        {confirming && (
          <Modal title={leaving ? t("members.confirmLeave", { name: member.name }) : t("members.confirmRestore", { name: member.name })} onClose={() => setConfirming(false)}>
            <p className={styles.confirmText}>{leaving ? t("members.confirmLeaveNote") : t("members.confirmRestoreNote")}</p>
            {setActive.isError && <p className={styles.error}>{t("members.error")}</p>}
            <div className={styles.confirmButtons}>
              <Button variant="secondary" onClick={() => setConfirming(false)}>{t("members.cancel")}</Button>
              <Button variant={leaving ? "warn" : "primary"} disabled={setActive.isPending} onClick={handleConfirm}>{label}</Button>
            </div>
          </Modal>
        )}
      </main>
    </>
  );
}
