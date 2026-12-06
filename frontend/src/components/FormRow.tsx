import type { ReactNode } from "react";
import styles from "./FormRow.module.css";

interface FormRowProps {
  icon?: ReactNode;
  label: string;
  /** true のとき、値の入力を行の下に全幅で置く(担当者・通知のように大きい部品用)。 */
  stacked?: boolean;
  children: ReactNode;
}

/** フォームの1行(アイコン+項目名+右寄せの値)。タップすると入力できる。 */
export function FormRow({ icon, label, stacked = false, children }: FormRowProps) {
  return (
    <label className={`${styles.row} ${stacked ? styles.stacked : ""}`}>
      <span className={styles.head}>
        {icon && <span className={styles.icon}>{icon}</span>}
        <span className={styles.label}>{label}</span>
      </span>
      <span className={styles.value}>{children}</span>
    </label>
  );
}
