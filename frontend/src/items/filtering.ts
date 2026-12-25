import type { Category, Item, Storage } from "../api/types";

export interface ItemFilters {
  category: Category | "all";
  storage: Storage | "all";
  owner: string; // 所有者の ID。"all" は指定なし
}

export const NO_FILTERS: ItemFilters = { category: "all", storage: "all", owner: "all" };

export function filterItems(items: readonly Item[], filters: ItemFilters): Item[] {
  return items.filter(
    (item) =>
      (filters.category === "all" || item.category === filters.category) &&
      (filters.storage === "all" || item.storage === filters.storage) &&
      (filters.owner === "all" || item.owner_id === filters.owner),
  );
}
