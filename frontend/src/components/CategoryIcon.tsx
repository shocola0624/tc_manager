import type { Category } from "../api/types";

/** カテゴリごとの色(文字・アイコン用 / 薄い背景)とアイコンの形。色だけでなく形でも見分ける。 */
const STYLE: Record<Category, { color: string; bg: string; paths: string[] }> = {
  dripper: { color: "#1B5FC4", bg: "#E3ECFA", paths: ["M5 6h14l-5 7v5h-4v-5z"] },
  // 手挽きミル(上にクランク)
  grinder: { color: "#8A5A2B", bg: "#F3E9DD", paths: ["M10 5h8", "M18 3v3", "M10 5v2", "M6 7h8l-1 7H7z", "M7 14h6v5a1 1 0 01-1 1H8a1 1 0 01-1-1z"] },
  scale: { color: "#0F7F78", bg: "#DDF1EF", paths: ["M5 7h14a1 1 0 011 1v9a1 1 0 01-1 1H5a1 1 0 01-1-1V8a1 1 0 011-1z", "M9 12h6"] },
  kettle: { color: "#C2491D", bg: "#FBE7DE", paths: ["M6 10h10v8H6z", "M16 12h2.5a1.5 1.5 0 010 3H16", "M9 10V7h4v3"] },
  pot: { color: "#7A4BB5", bg: "#EDE5F6", paths: ["M6 9h10v9a1 1 0 01-1 1H7a1 1 0 01-1-1z", "M6 12H4v3h2", "M9 6h4"] },
  scoop: { color: "#3E8E3A", bg: "#E4F2E2", paths: ["M10 6a4 4 0 100 8 4 4 0 000-8z", "M13 13l6 6"] },
  thermometer: { color: "#C03A6B", bg: "#F9E1EA", paths: ["M10 5a2 2 0 014 0v8a4 4 0 11-4 0z"] },
  server: { color: "#1E88A8", bg: "#DCEFF5", paths: ["M8 5h8l-1 14H9z", "M8.5 11h7"] },
  other: { color: "#5B6573", bg: "#ECEEF1", paths: ["M7 12h.01M12 12h.01M17 12h.01"] },
};

export function categoryColor(category: Category): string {
  return STYLE[category].color;
}

/** 行の左に置く、カテゴリの色つきアイコン(40px の角丸の四角)。 */
export function CategoryIcon({ category }: { category: Category }) {
  const s = STYLE[category];
  return (
    <span
      aria-hidden="true"
      style={{
        width: 40,
        height: 40,
        flex: "none",
        borderRadius: 10,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: s.bg,
        color: s.color,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width={24}
        height={24}
        fill="none"
        stroke="currentColor"
        strokeWidth={category === "other" ? 2.6 : 1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {s.paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}
