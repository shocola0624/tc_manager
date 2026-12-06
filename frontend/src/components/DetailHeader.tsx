import { useNavigate } from "react-router-dom";
import styles from "./DetailHeader.module.css";

interface DetailHeaderProps {
  label: string;
  fallbackTo: string;
}

/** 「‹ 戻る先の名前」の戻るリンク(活動詳細・器具の選択などのプッシュ画面用)。 */
export function DetailHeader({ label, fallbackTo }: DetailHeaderProps) {
  const navigate = useNavigate();

  function handleBack() {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallbackTo);
    }
  }

  return (
    <header className={styles.header}>
      <button type="button" className={styles.back} onClick={handleBack}>
        <span className={styles.chevron} aria-hidden="true">‹</span>
        {label}
      </button>
    </header>
  );
}
