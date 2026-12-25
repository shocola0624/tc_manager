import { describe, expect, it } from "vitest";
import type { Item } from "../api/types";
import { filterItems, NO_FILTERS } from "./filtering";

const base: Item = {
  item_id: "i1",
  owner_id: "u1",
  name: "V60",
  maker: "HARIO",
  category: "dripper",
  storage: "owner",
  note: "",
  quantity: 1,
  is_active: true,
};
const items: Item[] = [
  base,
  { ...base, item_id: "i2", owner_id: "CIRCLE", storage: "clubroom" },
  { ...base, item_id: "i3", owner_id: "CIRCLE", storage: "clubroom", category: "kettle" },
];

describe("filterItems", () => {
  it("指定がなければ全件を返す", () => {
    expect(filterItems(items, NO_FILTERS)).toHaveLength(3);
  });

  it("指定した条件をすべて満たすものだけを返す", () => {
    const result = filterItems(items, { category: "kettle", storage: "clubroom", owner: "CIRCLE" });
    expect(result.map((i) => i.item_id)).toEqual(["i3"]);
  });
});
