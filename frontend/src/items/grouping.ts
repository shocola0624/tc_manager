import type { Category, Item } from "../api/types";

/**
 * 同一品判定用の正規化(NFKC・大文字小文字無視・空白の圧縮)。
 * backend/sheets/item_grouping.py の normalize_text と同じ規則に保つこと。
 */
export function normalizeText(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * 「同一品」を束ねる表示・集計用のキー。参照用の ID ではない(CLAUDE.md §4: 品名を
 * 自然キーにして参照してはならない。assignments が参照するのは常に item_id)。
 */
export function groupKey(name: string, maker: string, category: Category): string {
  return JSON.stringify([normalizeText(name), normalizeText(maker), category]);
}

export interface ItemGroup {
  key: string;
  /** 表示名は最初に現れた行のもの(部員が直接編集した表記ゆれはそのまま見える) */
  name: string;
  maker: string;
  category: Category;
  /** 所有者ごとの行(個数付き) */
  rows: Item[];
  total: number;
}

type Sortable = Pick<Item, "name" | "maker" | "category">;

/** カテゴリー順。同じカテゴリーの中は品名、メーカーの順。 */
function compareByCategory(a: Sortable, b: Sortable): number {
  return (
    CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) ||
    a.name.localeCompare(b.name, "ja") ||
    a.maker.localeCompare(b.maker, "ja")
  );
}

/** items(有効行のみ想定)を品目ごとの ItemGroup にまとめる。所有者は区別しない。 */
export function groupItems(items: readonly Item[]): ItemGroup[] {
  const groups = new Map<string, ItemGroup>();
  for (const item of items) {
    const key = groupKey(item.name, item.maker, item.category);
    const group = groups.get(key);
    if (group) {
      group.rows.push(item);
      group.total += item.quantity;
    } else {
      groups.set(key, {
        key,
        name: item.name,
        maker: item.maker,
        category: item.category,
        rows: [item],
        total: item.quantity,
      });
    }
  }
  return [...groups.values()].sort(compareByCategory);
}

/** 所有者ごとに持ち物をまとめる(「誰が何を持っているか」の一覧用)。 */
export function groupByOwner(items: readonly Item[]): Map<string, Item[]> {
  const byOwner = new Map<string, Item[]>();
  for (const item of items) {
    const list = byOwner.get(item.owner_id);
    if (list) list.push(item);
    else byOwner.set(item.owner_id, [item]);
  }
  return byOwner;
}

/** カテゴリーの表示順。backend/discord_bot/confirm_announce.py の告知と同じ順に保つこと。 */
export const CATEGORIES: readonly Category[] = [
  "dripper",
  "grinder",
  "scale",
  "server",
  "pot",
  "kettle",
  "thermometer",
  "scoop",
  "other",
];

/** 持ち物をカテゴリー順に並べる。同じカテゴリーの中は品名、メーカーの順。 */
export function sortByCategory(items: readonly Item[]): Item[] {
  return [...items].sort(compareByCategory);
}

/** 持ち物をカテゴリーごとにまとめる(空のカテゴリーは除く)。並びは sortByCategory と同じ。 */
export function itemsByCategory(items: readonly Item[]): { category: Category; items: Item[] }[] {
  const sorted = sortByCategory(items);
  return CATEGORIES.map((category) => ({
    category,
    items: sorted.filter((item) => item.category === category),
  })).filter((entry) => entry.items.length > 0);
}

/** グループをカテゴリー順に並べ替えて、カテゴリーごとにまとめる(空のカテゴリーは除く)。 */
export function groupsByCategory(groups: readonly ItemGroup[]): { category: Category; groups: ItemGroup[] }[] {
  return CATEGORIES.map((category) => ({
    category,
    groups: groups.filter((g) => g.category === category),
  })).filter((entry) => entry.groups.length > 0);
}

/** カテゴリーコード -> 色トークン。未知のコードは --cat-other にフォールバックする。 */
export function categoryColorVar(category: string): string {
  return `var(--cat-${(CATEGORIES as readonly string[]).includes(category) ? category : "other"})`;
}


/** 追加画面の並び。カテゴリーごとに、記入した品目と登録済みの品目をまとめる(空のカテゴリーは除く)。 */
export function addSections<E extends { category: Category }>(
  groups: readonly ItemGroup[],
  entries: readonly E[],
): { category: Category; entries: E[]; groups: ItemGroup[] }[] {
  return CATEGORIES.map((category) => ({
    category,
    entries: entries.filter((e) => e.category === category),
    groups: groups.filter((g) => g.category === category),
  })).filter((section) => section.entries.length > 0 || section.groups.length > 0);
}
