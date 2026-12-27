import type { Category } from "../api/types";

/** カテゴリごとのアイコンの形。色(styles/tokens.css)だけでなく形でも見分ける。 */
const PATHS: Record<Category, string[]> = {
  // 円すいのドリッパーと、落ちるしずく
  dripper: ["M4 4h16l-5.5 9h-5z", "M6 16h12", "M12 18.5v.5M12 21.5v.01"],
  // 手挽きミル(上にクランク)
  grinder: ["M10 5h8", "M18 3v3", "M10 5v2", "M6 7h8l-1 7H7z", "M7 14h6v5a1 1 0 01-1 1H8a1 1 0 01-1-1z"],
  scale: ["M5 7h14a1 1 0 011 1v9a1 1 0 01-1 1H5a1 1 0 01-1-1V8a1 1 0 011-1z", "M9 12h6"],
  // 細い注ぎ口のドリップケトル
  kettle: ["M9 10h8l1.5 10h-11z", "M10 10c.5-3 5.5-3 6 0", "M13 7.7V6", "M17.3 12c4.5 0 4.5 6 .9 6", "M8 17.5C4 17.5 6.5 8 2.5 7.5"],
  pot: ["M6 9h10v9a1 1 0 01-1 1H7a1 1 0 01-1-1z", "M6 12H4v3h2", "M9 6h4"],
  scoop: ["M10 6a4 4 0 100 8 4 4 0 000-8z", "M13 13l6 6"],
  thermometer: ["M10 5a2 2 0 014 0v8a4 4 0 11-4 0z"],
  // 下に広がるガラスのサーバー(注ぎ口・角ばった取っ手・目盛り)
  server: [
    "M2.5 3.5L5 4h10.5l2.7 13q.2.9-.3 1.6l-.8 1q-.5.6-1.3.6H5q-.8 0-1.3-.6l-.8-1q-.5-.7-.3-1.6L5 5.5z",
    "M16 6h3.5l2.5 5-4.5 4",
    "M10 9v.01M10 15v.01",
  ],
  other: ["M7 12h.01M12 12h.01M17 12h.01"],
};

export function categoryColor(category: Category): string {
  return `var(--cat-${category in PATHS ? category : "other"})`;
}

/**
 * カテゴリのアイコン。既定は行の左に置く 40px の角丸の四角、small はチップや札の中の
 * 18px(背景なし)。small の色は、囲む側が --icon-color を指定すれば置き換わる。
 */
export function CategoryIcon({ category, small = false }: { category: Category; small?: boolean }) {
  const key = category in PATHS ? category : "other";
  const size = small ? 18 : 24;
  return (
    <span
      aria-hidden="true"
      style={{
        width: small ? size : 40,
        height: small ? size : 40,
        flex: "none",
        borderRadius: 10,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        background: small ? "none" : `var(--cat-${key}-bg)`,
        color: small ? `var(--icon-color, var(--cat-${key}))` : `var(--cat-${key})`,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth={key === "other" ? 2.6 : 1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {PATHS[key].map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}
