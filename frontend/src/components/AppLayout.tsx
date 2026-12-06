import { Outlet } from "react-router-dom";
import { AppNav } from "./AppNav";
import styles from "./AppLayout.module.css";
import { TopHeader } from "./TopHeader";

/**
 * ログイン済みエリア共通のレイアウト。薄い写真の背景、上部ヘッダー(ロゴ＋アバター)、
 * 遷移(PCは左レール・狭い画面は下タブ)を全画面で共通にする。活動詳細・器具の選択などの
 * プッシュ画面では、その下に各ページ自身が DetailHeader(戻る矢印)を重ねて描画する。
 */
export function AppLayout() {
  return (
    <div className={styles.shell}>
      <div className={styles.photo} aria-hidden="true" />
      <AppNav />
      <div className={styles.content}>
        <TopHeader />
        <Outlet />
      </div>
    </div>
  );
}
