import { Link, NavLink } from "react-router-dom";
import iconUrl from "../assets/icon.jpg";
import { useI18n } from "../i18n/useI18n";
import { ActivitiesIcon, CalendarGridIcon, HomeIcon, ItemsIcon, MembersIcon, TasksIcon } from "./icons";
import styles from "./AppNav.module.css";
import { useNavBadges } from "./useNavBadges";

/**
 * 全画面共通の遷移。PC(1024px以上)は左のレール、それ未満は下のタブ。
 * 件数バッジは橙(要対応): 活動日=未回答の活動数、タスク=自分の未完了数(期限切れがあれば濃く)。
 */
export function AppNav() {
  const { t } = useI18n();
  const badges = useNavBadges();
  const items = [
    { to: "/", Icon: HomeIcon, label: t("nav.home"), end: true, badge: 0, strong: false },
    { to: "/activities", Icon: ActivitiesIcon, label: t("nav.activities"), end: false, badge: badges.unanswered, strong: false },
    { to: "/items", Icon: ItemsIcon, label: t("nav.items"), end: false, badge: 0, strong: false },
    { to: "/tasks", Icon: TasksIcon, label: t("nav.tasks"), end: false, badge: badges.openTasks, strong: badges.hasOverdueTask },
    { to: "/calendar", Icon: CalendarGridIcon, label: t("nav.calendar"), end: false, badge: 0, strong: false },
  ];
  // 下タブは5つのまま。メンバーは広い画面(左レール)だけ、スマホはホームの大ボタンから入る
  const railOnly = { to: "/members", Icon: MembersIcon, label: t("nav.members"), end: false, badge: 0, strong: false };
  return (
    <nav className={styles.nav} aria-label={t("nav.label")}>
      <Link to="/" className={styles.brand}>
        <img src={iconUrl} alt="" className={styles.brandIcon} />
        <span className={styles.brandName}>{t("app.wordmark")}</span>
      </Link>
      {items.map(({ to, Icon, label, end, badge, strong }) => (
        <NavLink key={to} to={to} end={end} className={styles.item}>
          <Icon className={styles.icon} />
          <span className={styles.label}>{label}</span>
          {badge > 0 ? <span className={`${styles.badge} ${strong ? styles.badgeStrong : ""}`}>{badge}</span> : null}
        </NavLink>
      ))}
      <NavLink to={railOnly.to} className={`${styles.item} ${styles.railOnly}`}>
        <railOnly.Icon className={styles.icon} />
        <span className={styles.label}>{railOnly.label}</span>
      </NavLink>
    </nav>
  );
}
