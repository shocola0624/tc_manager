import type { CSSProperties } from "react";
import type { Category } from "../api/types";
import { CategoryIcon } from "../components/CategoryIcon";
import { useI18n } from "../i18n/useI18n";
import { categoryColorVar } from "./grouping";
import styles from "./CategoryBadge.module.css";

/** カテゴリーのアイコン + ラベル。色だけに頼らず名称も必ず表示する。 */
export function CategoryBadge({ category }: { category: Category }) {
  const { t } = useI18n();
  return (
    <span className={styles.badge} style={{ "--cat-color": categoryColorVar(category) } as CSSProperties}>
      <CategoryIcon category={category} size="small" />
      {t(`categories.${category}`)}
    </span>
  );
}
