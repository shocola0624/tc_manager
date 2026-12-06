import type { ReactNode } from "react";
import styles from "./PageHeader.module.css";

/** 一覧画面の見出し(大きな題名)と、右端の主な操作(追加ボタンなど)。 */
export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className={styles.row}>
      <h1 className={styles.title}>{title}</h1>
      {action}
    </div>
  );
}
