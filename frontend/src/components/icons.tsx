import type { SVGProps } from "react";

/** 活動日一覧(カレンダー)アイコン。NavTiles と TopHeader で共通利用する。 */
export function ActivitiesIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 9.5h16" />
      <path d="M8 3v4M16 3v4" />
    </svg>
  );
}

/** 持ち物一覧(箱)アイコン。NavTiles と TopHeader で共通利用する。 */
export function ItemsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M4 8l8-4 8 4-8 4-8-4z" />
      <path d="M4 8v8l8 4 8-4V8" />
      <path d="M12 12v8" />
    </svg>
  );
}

/** タスク一覧(チェックリスト)アイコン。NavTiles で使う。 */
export function TasksIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M9 6h10M9 12h10M9 18h10" />
      <path d="M4.5 6l1 1 2-2" />
      <path d="M4.5 12l1 1 2-2" />
      <path d="M4.5 18l1 1 2-2" />
    </svg>
  );
}

/** カレンダー月表示アイコン(マス目)。活動日一覧(ActivitiesIcon)とは別の、
 * 月グリッド画面への導線として使う。 */
export function CalendarGridIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="3.5" y="4.5" width="17" height="16" rx="2" />
      <path d="M3.5 9.5h17" />
      <path d="M9 4.5v-1.5M15 4.5v-1.5" />
      <path d="M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01" strokeWidth={2.4} />
    </svg>
  );
}

/** 人マークアイコン。アカウントメニューのアバターボタンで使う。 */
export function PersonIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="8" r="3.5" />
      <path d="M4.5 20c1.2-4 4-6 7.5-6s6.3 2 7.5 6" />
    </svg>
  );
}

/** ホームアイコン(ホーム画面のナビ用)。 */
export function HomeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M4 11l8-7 8 7" />
      <path d="M6 10v10h12V10" />
    </svg>
  );
}

const lineProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

/** 時計アイコン(フォームの時間・長さ)。 */
export function ClockIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...lineProps} {...props}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l3 2" />
    </svg>
  );
}

/** 場所ピンのアイコン(フォームの場所)。 */
export function PinIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...lineProps} {...props}>
      <path d="M12 21s6-5.5 6-10a6 6 0 10-12 0c0 4.5 6 10 6 10z" />
      <circle cx="12" cy="11" r="2" />
    </svg>
  );
}

/** ベルのアイコン(フォームの通知)。 */
export function BellIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...lineProps} {...props}>
      <path d="M6 17V11a6 6 0 1112 0v6l1.5 2h-15z" />
      <path d="M10 21h4" />
    </svg>
  );
}

/** メンバー(人が2人)アイコン。左レールの「メンバー」とホームの入口で使う。 */
export function MembersIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 19.5c.9-3.4 3.2-5 6-5s5.1 1.6 6 5" />
      <circle cx="17" cy="9" r="2.4" />
      <path d="M17 14c2.2.2 3.6 1.6 4.2 4" />
    </svg>
  );
}

/** 買い物かご(購入済みのボタン)アイコン。 */
export function CartIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M3 4h2l2.2 10.5a1 1 0 001 .8h8.6a1 1 0 001-.8L19 8H6.2" /><circle cx="9" cy="19" r="1.2" /><circle cx="17" cy="19" r="1.2" />
    </svg>
  );
}

/** チェックマーク。状態を色だけでなく形でも示すために使う。 */
export function CheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** しおり(お気に入りに登録)アイコン。 */
export function BookmarkIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M6 4h12v16l-6-4-6 4z" />
    </svg>
  );
}

/** 追加(+)アイコン。文字の「＋」と違い、フォントによって位置が変わらない。 */
export function PlusIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...lineProps} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/** 左向きの矢印(前へ)アイコン。 */
export function ChevronLeftIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...lineProps} {...props}>
      <path d="M14.75 6l-5.5 6 5.5 6" />
    </svg>
  );
}

/** 右向きの矢印(次へ)アイコン。 */
export function ChevronRightIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...lineProps} {...props}>
      <path d="M9.25 6l5.5 6-5.5 6" />
    </svg>
  );
}
