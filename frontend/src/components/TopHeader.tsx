import { Link, useLocation } from "react-router-dom";
import iconUrl from "../assets/icon.jpg";
import { useI18n } from "../i18n/useI18n";
import { AccountMenu } from "./AccountMenu";
import styles from "./TopHeader.module.css";

/**
 * ワードマーク＋ナビゲーション＋アバターの上部ヘッダー(全画面で表示)。ワードマークは
 * ホームへのリンクを兼ね、他の画面では活動日・持ち物などのテキストリンクで直接遷移できる。
 * ホームには同じ遷移の1行リストがあるため、ホームではテキストリンクを出さない。
 */
export function TopHeader() {
  const { t } = useI18n();
  const location = useLocation();

  return (
    <header className={styles.header}>
      <div className={styles.leftGroup}>
        <Link to="/" className={styles.brand}>
          <img src={iconUrl} alt="" className={styles.brandIcon} />
          <span className={styles.wordmark}>{t("app.wordmark")}</span>
        </Link>
        {location.pathname !== "/" && (
          <nav className={styles.nav}>
            <Link
              to="/activities"
              className={styles.navButton}
              aria-current={location.pathname === "/activities" ? "page" : undefined}
            >
              {t("nav.activities")}
            </Link>
            <Link
              to="/items"
              className={styles.navButton}
              aria-current={location.pathname === "/items" ? "page" : undefined}
            >
              {t("nav.items")}
            </Link>
            <Link
              to="/tasks"
              className={styles.navButton}
              aria-current={location.pathname === "/tasks" ? "page" : undefined}
            >
              {t("nav.tasks")}
            </Link>
            <Link
              to="/calendar"
              className={styles.navButton}
              aria-current={location.pathname === "/calendar" ? "page" : undefined}
            >
              {t("nav.calendar")}
            </Link>
          </nav>
        )}
      </div>
      <AccountMenu />
    </header>
  );
}
