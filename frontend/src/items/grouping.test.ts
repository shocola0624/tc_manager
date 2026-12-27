import { describe, expect, it } from "vitest";
import type { Item } from "../api/types";
import { addSections, groupItems, groupByOwner, groupKey, groupsByCategory, itemsByCategory, normalizeText, sortByCategory } from "./grouping";

function item(overrides: Partial<Item>): Item {
  return {
    item_id: "i1",
    owner_id: "u1",
    name: "V60",
    maker: "Hario",
    category: "dripper",
    storage: "owner",
    note: "",
    quantity: 1,
    is_active: true,
    ...overrides,
  };
}

describe("normalizeText", () => {
  it("全角・大文字小文字・空白のゆれを吸収する", () => {
    expect(normalizeText("　Ｖ６０  02 ")).toBe("v60 02");
  });
});

describe("groupItems", () => {
  it("所有者が違っても同一品を 1 グループにまとめ、個数を合算する", () => {
    const groups = groupItems([
      item({ item_id: "i1", owner_id: "u1", quantity: 2 }),
      item({ item_id: "i2", owner_id: "u2", name: "ｖ60", maker: "HARIO", quantity: 3 }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].total).toBe(5);
    expect(groups[0].rows.map((r) => r.owner_id)).toEqual(["u1", "u2"]);
  });

  it("メーカーまたはカテゴリーが違えば別グループ", () => {
    const groups = groupItems([
      item({ item_id: "i1" }),
      item({ item_id: "i2", maker: "Kalita" }),
      item({ item_id: "i3", category: "server" }),
    ]);

    expect(groups).toHaveLength(3);
    expect(groupKey("V60", "Hario", "dripper")).not.toBe(groupKey("V60", "Hario", "server"));
  });
});

describe("groupByOwner", () => {
  it("所有者ごとにまとめる", () => {
    const byOwner = groupByOwner([
      item({ item_id: "i1", owner_id: "u1" }),
      item({ item_id: "i2", owner_id: "u2" }),
      item({ item_id: "i3", owner_id: "u1" }),
    ]);

    expect(byOwner.get("u1")?.map((i) => i.item_id)).toEqual(["i1", "i3"]);
    expect(byOwner.get("u2")).toHaveLength(1);
  });
});

describe("groupsByCategory", () => {
  it("カテゴリー順に並べ、空のカテゴリーは除く", () => {
    const result = groupsByCategory(
      groupItems([
        item({ item_id: "i1", category: "server", name: "S" }),
        item({ item_id: "i2", category: "dripper", name: "D" }),
      ]),
    );

    expect(result.map((entry) => entry.category)).toEqual(["dripper", "server"]);
  });
});

describe("addSections", () => {
  it("記入した品目を、そのカテゴリーの区分に入れる", () => {
    const groups = groupItems([item({ category: "dripper" }), item({ item_id: "i2", category: "kettle" })]);
    const result = addSections(groups, [{ category: "dripper" as const }, { category: "scale" as const }]);
    expect(result.map((s) => [s.category, s.entries.length, s.groups.length])).toEqual([
      ["dripper", 1, 1],
      ["scale", 1, 0],
      ["kettle", 0, 1],
    ]);
  });
});

describe("sortByCategory", () => {
  it("カテゴリー順に並べ、同じカテゴリーの中は品名順にする", () => {
    const base = { owner_id: "u1", maker: "", storage: "owner", note: "", quantity: 1, is_active: true } as const;
    const items = [
      { ...base, item_id: "1", name: "A", category: "scoop" as const },
      { ...base, item_id: "2", name: "B", category: "dripper" as const },
      { ...base, item_id: "3", name: "A", category: "server" as const },
      { ...base, item_id: "4", name: "A", category: "dripper" as const },
    ];
    expect(sortByCategory(items).map((i) => i.item_id)).toEqual(["4", "2", "3", "1"]);
    expect(groupItems(items).map((g) => [g.category, g.name])).toEqual([
      ["dripper", "A"],
      ["dripper", "B"],
      ["server", "A"],
      ["scoop", "A"],
    ]);
  });
});

describe("itemsByCategory", () => {
  it("カテゴリーの表示順にまとめ、中は品名順にし、持っていないカテゴリーは出さない", () => {
    const sections = itemsByCategory([
      item({ item_id: "i1", name: "計量スプーン", category: "scoop" }),
      item({ item_id: "i2", name: "V60" }),
      item({ item_id: "i3", name: "C40", category: "grinder" }),
      item({ item_id: "i4", name: "Kono" }),
    ]);
    expect(sections.map((s) => [s.category, s.items.map((i) => i.item_id)])).toEqual([
      ["dripper", ["i4", "i2"]],
      ["grinder", ["i3"]],
      ["scoop", ["i1"]],
    ]);
  });

  it("持ち物がなければ空", () => {
    expect(itemsByCategory([])).toEqual([]);
  });
});
