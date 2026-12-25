import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useUsers } from "../api/hooks";
import type { Role } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { DetailHeader } from "../components/DetailHeader";
import { useI18n } from "../i18n/useI18n";
import { splitMembers } from "./membersModel";
import styles from "./Members.module.css";

/** 役割の印は幹部・運営チームだけに付ける(部員は印なし)。 */
export function RoleBadge({ role }: { role: Role }) {
  const { t } = useI18n();
  if (role === "member") return null;
  return <span className={`${styles.badge} ${role === "admin" ? styles.badgeAdmin : ""}`}>{t(`roles.${role}`)}</span>;
}

/** メンバー一覧。全員が見られる。並びは 役職 > 学年 > 名前。押すとその人のプロフィールへ。 */
export function MembersPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const usersQuery = useUsers();
  const { active, left } = useMemo(() => splitMembers(usersQuery.data?.data ?? []), [usersQuery.data]);

  if (usersQuery.isPending || !user) return <p>{t("common.loading")}</p>;

  return (
    <>
      <DetailHeader label={t("nav.home")} fallbackTo="/" />
      <main className={styles.col}>
        <h1 className={styles.h1}>
          {t("members.title")}
          <span className={styles.count}>{t("members.count", { count: active.length })}</span>
        </h1>
        <ul className={styles.list}>
          {active.map((m) => (
            <li key={m.discord_user_id}>
              <Link to={`/members/${encodeURIComponent(m.discord_user_id)}`} className={styles.row}>
                <b className={styles.name}>{m.name}</b>
                <RoleBadge role={m.role} />
                <span className={styles.grade}>{m.grade}</span>
                <span className={styles.chev} aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
        {user.role === "admin" && left.length > 0 && (
          <Link to="/members/left" className={styles.leftLink}>
            {t("members.leftLink", { count: left.length })}
            <span aria-hidden="true"> ›</span>
          </Link>
        )}
      </main>
    </>
  );
}

/** 退会済みの一覧(幹部だけ。復帰させるため)。 */
export function LeftMembersPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const usersQuery = useUsers();
  const { left } = useMemo(() => splitMembers(usersQuery.data?.data ?? []), [usersQuery.data]);

  if (usersQuery.isPending || !user) return <p>{t("common.loading")}</p>;

  return (
    <>
      <DetailHeader label={t("members.title")} fallbackTo="/members" />
      <main className={styles.col}>
        <h1 className={styles.h1}>
          {t("members.leftTitle")}
          <span className={styles.count}>{t("members.count", { count: left.length })}</span>
        </h1>
        <ul className={styles.list}>
          {left.map((m) => (
            <li key={m.discord_user_id}>
              <Link to={`/members/${encodeURIComponent(m.discord_user_id)}`} className={styles.row}>
                <b className={styles.name}>{m.name}</b>
                <span className={styles.grade}>{m.grade}</span>
                <span className={styles.chev} aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
