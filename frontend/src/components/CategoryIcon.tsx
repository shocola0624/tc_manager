import type { Category } from "../api/types";

/** カテゴリごとのアイコンの形。色(styles/tokens.css)だけでなく形でも見分ける。 */
const PATHS: Record<Category, string[]> = {
  // 円すいのドリッパーと、落ちるしずく
  dripper: ["M4 4h16l-5.5 9h-5z", "M6 16h12", "M12 18.5v.5M12 21.5v.01"],
  // 手挽きミル(上にクランク)
  grinder: ["M10 5h8", "M18 3v3", "M10 5v2", "M6 7h8l-1 7H7z", "M7 14h6v5a1 1 0 01-1 1H8a1 1 0 01-1-1z"],
  scale: ["M5 7h14a1 1 0 011 1v9a1 1 0 01-1 1H5a1 1 0 01-1-1V8a1 1 0 011-1z", "M9 12h6"],
  kettle: ["M6.500 5h9v13h-9z", "M6.500 6.500L4 5.500l2.500 4", "M15.500 7.500h3.500v8h-3.500", "M4.500 18h13v3h-13z", "M17.500 19.500h2a2 2 0 002-2v-1", "M11 8.500v5"],
  // 細い注ぎ口のドリップポット
  pot: ["M9 10h8l1.5 10h-11z", "M10 10c.5-3 5.5-3 6 0", "M13 7.7V6", "M17.3 12c4.5 0 4.5 6 .9 6", "M8 17.5C4 17.5 6.5 8 2.5 7.5"],
  scoop: ["M2.500 10h10v2.500a5 5 0 01-10 0z", "M12.500 10H21a1.500 1.500 0 010 3h-8.500"],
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

/** box は枠、icon は絵の大きさ。small だけ背景を付けず、色は囲む側の --icon-color で置き換えられる。 */
const SIZES = {
  row: { box: 40, icon: 24 }, // 行の左
  chip: { box: 24, icon: 22 }, // 横に並べる持ち物
  small: { box: 18, icon: 18 }, // 絞り込みのチップや札の中
};

/** カテゴリのアイコン。 */
export function CategoryIcon({ category, size = "row" }: { category: Category; size?: keyof typeof SIZES }) {
  const key = category in PATHS ? category : "other";
  const { box, icon } = SIZES[size];
  const small = size === "small";
  return (
    <span
      aria-hidden="true"
      style={{
        width: box,
        height: box,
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
        width={icon}
        height={icon}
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
