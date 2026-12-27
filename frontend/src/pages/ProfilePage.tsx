import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/useI18n";
import { ProfileView } from "../members/ProfileView";
import styles from "../members/ProfileView.module.css";

/** 自分のプロフィール(ヘッダーのアバターメニューから遷移)。編集と持ち物の追加は、それぞれの画面で行う。 */
export function ProfilePage() {
  const { t } = useI18n();
  const { user } = useAuth();

  if (!user) return <p>{t("common.loading")}</p>;

  return (
    <ProfileView
      profile={user}
      titleAction={
        <Link to="/profile/edit" className={styles.edit}>
          {t("profile.editButton")}
        </Link>
      }
      itemsAction={
        <Link to="/items/add?from=profile" className={styles.add} aria-label={t("profile.addItemLabel")}>
          <svg viewBox="0 0 24 24" className={styles.addIcon} aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          {t("profile.addItemButton")}
        </Link>
      }
    />
  );
}
