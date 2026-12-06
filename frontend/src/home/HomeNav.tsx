import { Link } from "react-router-dom";
import { ActivitiesIcon, CalendarGridIcon, HomeIcon, ItemsIcon, TasksIcon } from "../components/icons";
import { useI18n } from "../i18n/useI18n";
import styles from "./HomeNav.module.css";

interface HomeNavProps {
  unansweredCount: number;
  openTaskCount: number;
  hasOverdueTask: boolean;
}

/**
 * ホームの遷移。PC(1024px以上)は左のレール、それ未満は下のタブ。
 * 件数バッジは橙(要対応)。他の画面は上部ヘッダーのリンクで遷移する。
 */
export function HomeNav({ unansweredCount, openTaskCount, hasOverdueTask }: HomeNavProps) {
  const { t } = useI18n();
  const items = [
    { to: "/", Icon: HomeIcon, label: t("nav.home"), current: true, badge: 0 },
    { to: "/activities", Icon: ActivitiesIcon, label: t("nav.activities"), badge: unansweredCount },
    { to: "/items", Icon: ItemsIcon, label: t("nav.items"), badge: 0 },
    { to: "/tasks", Icon: TasksIcon, label: t("nav.tasks"), badge: openTaskCount, strong: hasOverdueTask },
    { to: "/calendar", Icon: CalendarGridIcon, label: t("nav.calendar"), badge: 0 },
  ];
  return (
    <nav className={styles.nav}>
      {items.map(({ to, Icon, label, current, badge, strong }) => (
        <Link
          key={to}
          to={to}
          className={styles.item}
          aria-current={current ? "page" : undefined}
        >
          <Icon className={styles.icon} />
          <span className={styles.label}>{label}</span>
          {badge > 0 ? <span className={`${styles.badge} ${strong ? styles.badgeStrong : ""}`}>{badge}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
