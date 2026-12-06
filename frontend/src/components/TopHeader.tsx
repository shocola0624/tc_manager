import { Link } from "react-router-dom";
import iconUrl from "../assets/icon.jpg";
import { useI18n } from "../i18n/useI18n";
import { AccountMenu } from "./AccountMenu";
import styles from "./TopHeader.module.css";

/**
 * ロゴ(ホームへのリンク)とアバターだけの上部ヘッダー。遷移は AppNav(左レール/下タブ)が担う。
 * PC(1024px以上)ではロゴがレール側にあるため、ここにはアバターだけを置く。
 */
export function TopHeader() {
  const { t } = useI18n();
  return (
    <header className={styles.header}>
      <Link to="/" className={styles.brand}>
        <img src={iconUrl} alt="" className={styles.brandIcon} />
        <span className={styles.wordmark}>{t("app.wordmark")}</span>
      </Link>
      <AccountMenu />
    </header>
  );
}
