import { describe, expect, it } from "vitest";
import type { Attendance, AttendanceCheck, User } from "../api/types";
import { buildCheckRows } from "./attendanceCheckModel";

const user = (id: string, kana: string): User => ({
  discord_user_id: id, name: id, role: "member", is_active: true, locale: "ja", registered_at: null, grade: "B1", name_kana: kana,
});
const users = [user("a", "あ"), user("b", "い"), user("c", "う")];
const rsvp = (id: string, status: Attendance["status"]): Attendance => ({
  activity_id: "x", discord_user_id: id, status, updated_at: "2026-01-01T00:00:00+09:00",
});

describe("buildCheckRows", () => {
  it("lists people who said they are attending, unchecked", () => {
    const rows = buildCheckRows(users, [rsvp("a", "attending"), rsvp("b", "absent")], [], new Set(), new Map());
    expect(rows.map((r) => [r.user.discord_user_id, r.present])).toEqual([["a", false]]);
  });
  it("applies overrides and extras", () => {
    const rows = buildCheckRows(users, [rsvp("a", "attending")], [], new Set(["c"]), new Map([["a", true]]));
    expect(rows.map((r) => [r.user.discord_user_id, r.present])).toEqual([["a", true], ["c", true]]);
  });
  it("uses the saved check instead of RSVPs once saved", () => {
    const saved: AttendanceCheck[] = [{ activity_id: "x", discord_user_id: "b", present: false, checked_by: "a", checked_at: "" }];
    const rows = buildCheckRows(users, [rsvp("a", "attending")], saved, new Set(), new Map());
    expect(rows.map((r) => [r.user.discord_user_id, r.present])).toEqual([["b", false]]);
  });
});
