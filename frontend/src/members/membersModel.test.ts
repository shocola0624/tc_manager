import { describe, expect, it } from "vitest";
import type { User } from "../api/types";
import { compareMembers, gradeRank, splitMembers } from "./membersModel";

function u(over: Partial<User>): User {
  return {
    discord_user_id: over.name ?? "x", name: "x", role: "member", is_active: true, locale: "ja",
    registered_at: null, grade: "", name_kana: "", ...over,
  };
}

describe("gradeRank", () => {
  it("orders B < M < D and unknown last", () => {
    expect(gradeRank("B1")).toBeLessThan(gradeRank("B4"));
    expect(gradeRank("B4")).toBeLessThan(gradeRank("M1"));
    expect(gradeRank("M2")).toBeLessThan(gradeRank("D1"));
    expect(gradeRank("")).toBeGreaterThan(gradeRank("D3"));
  });
});

describe("splitMembers", () => {
  it("sorts by role, then grade, then kana; separates left members", () => {
    const users = [
      u({ name: "m-b2", grade: "B2", name_kana: "あ" }),
      u({ name: "m-b1-ka", grade: "B1", name_kana: "か" }),
      u({ name: "m-b1-a", grade: "B1", name_kana: "あ" }),
      u({ name: "off", role: "officer", grade: "B4" }),
      u({ name: "adm", role: "admin", grade: "M2" }),
      u({ name: "gone", is_active: false }),
    ];
    const { active, left } = splitMembers(users);
    expect(active.map((x) => x.name)).toEqual(["adm", "off", "m-b1-a", "m-b1-ka", "m-b2"]);
    expect(left.map((x) => x.name)).toEqual(["gone"]);
    expect(compareMembers(active[0], active[1])).toBeLessThan(0);
  });
});
