import { describe, expect, it } from "vitest";
import type { Attendance, AttendanceCheck, User } from "../api/types";
import { buildCheckRows, isCheckWindow } from "./attendanceCheckModel";

const user = (id: string, kana: string): User => ({
  discord_user_id: id, name: id, role: "member", is_active: true, locale: "ja", registered_at: null, grade: "B1", name_kana: kana,
});
const users = [user("a", "あ"), user("b", "い"), user("c", "う")];
const rsvp = (id: string, status: Attendance["status"]): Attendance => ({
  activity_id: "x", discord_user_id: id, status, updated_at: "2026-01-01T00:00:00+09:00",
});

describe("buildCheckRows", () => {
  it("pre-checks people who said they are attending", () => {
    const rows = buildCheckRows(users, [rsvp("a", "attending"), rsvp("b", "absent")], [], new Set(), new Map());
    expect(rows.map((r) => [r.user.discord_user_id, r.present])).toEqual([["a", true]]);
  });
  it("applies overrides and extras", () => {
    const rows = buildCheckRows(users, [rsvp("a", "attending")], [], new Set(["c"]), new Map([["a", false]]));
    expect(rows.map((r) => [r.user.discord_user_id, r.present])).toEqual([["a", false], ["c", true]]);
  });
  it("uses the saved check instead of RSVPs once saved", () => {
    const saved: AttendanceCheck[] = [{ activity_id: "x", discord_user_id: "b", present: false, checked_by: "a", checked_at: "" }];
    const rows = buildCheckRows(users, [rsvp("a", "attending")], saved, new Set(), new Map());
    expect(rows.map((r) => [r.user.discord_user_id, r.present])).toEqual([["b", false]]);
  });
});

describe("isCheckWindow", () => {
  const start = "2026-12-24T10:00:00+09:00";
  it("is open from 30 minutes before to 3 hours after the end", () => {
    expect(isCheckWindow(start, 60, new Date("2026-12-24T09:29:00+09:00"))).toBe(false);
    expect(isCheckWindow(start, 60, new Date("2026-12-24T09:31:00+09:00"))).toBe(true);
    expect(isCheckWindow(start, 60, new Date("2026-12-24T13:59:00+09:00"))).toBe(true);
    expect(isCheckWindow(start, 60, new Date("2026-12-24T14:01:00+09:00"))).toBe(false);
  });
});
