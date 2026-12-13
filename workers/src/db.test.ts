import { describe, expect, it, vi } from "vitest";
import {
  fetchActivities,
  fetchAssignees,
  fetchReminderLog,
  fetchTasks,
  joinTarget,
  recordSentReminders,
  writeEventIds,
  type Query,
} from "./db";

describe("joinTarget", () => {
  it("matches the backend's rule (対象者の見え方を画面・Discord と揃える)", () => {
    expect(joinTarget(false, "1年生のみ")).toBe("1年生のみ");
    expect(joinTarget(true, "")).toBe("イベント参加者");
    expect(joinTarget(true, "見学者")).toBe("イベント参加者、見学者");
  });
});

describe("fetch*", () => {
  it("maps task rows and nulls", async () => {
    const query: Query = async () => [
      {
        task_id: "t1", title: "買い出し", description: null, due_at: "2026-12-19T10:00:00+09:00",
        status: "todo", visibility: "member", related_activity_id: null, reminder_offsets: "-1d",
        google_event_id: null, is_active: true,
      },
    ];
    expect(await fetchTasks(query)).toEqual([
      {
        task_id: "t1", title: "買い出し", description: "", due_at: "2026-12-19T10:00:00+09:00",
        status: "todo", visibility: "member", related_activity_id: null, reminder_offsets: "-1d",
        google_event_id: null, is_active: true,
      },
    ]);
  });

  it("only selects tasks with a deadline, and asks for JST ISO strings", async () => {
    const query = vi.fn<Query>(async () => []);
    await fetchTasks(query);
    const sql = query.mock.calls[0]![0];
    expect(sql).toContain("due_at IS NOT NULL");
    expect(sql).toContain("Asia/Tokyo");
  });

  it("maps activities, joining the target the same way the app does", async () => {
    const query: Query = async () => [
      {
        activity_id: "a1", starts_at: "2026-12-20T13:30:00+09:00", duration_min: "150", location: null,
        title: "抽出会", description: "", target_participants: true, target_note: "見学者",
        google_event_id: "tcabc", is_active: true,
      },
    ];
    const [a] = await fetchActivities(query);
    expect(a).toMatchObject({ duration_min: 150, location: "", target: "イベント参加者、見学者", google_event_id: "tcabc" });
  });

  it("maps assignees and the reminder log", async () => {
    const assignees = await fetchAssignees(async () => [
      { task_id: "t1", member_id: "u1", label: null },
      { task_id: "t1", member_id: null, label: "会計部門" },
    ]);
    expect(assignees).toEqual([
      { task_id: "t1", member_id: "u1", label: null },
      { task_id: "t1", member_id: null, label: "会計部門" },
    ]);
    const log = await fetchReminderLog(async () => [
      { task_id: "t1", offset_key: "-1d", channel: "guild", member_id: "", sent_at: "2026-12-18T10:00:00+09:00" },
    ]);
    expect(log[0]).toMatchObject({ channel: "guild", member_id: "" });
  });
});

describe("recordSentReminders", () => {
  it("does nothing for an empty list", async () => {
    const query = vi.fn<Query>(async () => []);
    await recordSentReminders(query, []);
    expect(query).not.toHaveBeenCalled();
  });

  it("writes all rows in one statement and lets the primary key drop duplicates", async () => {
    const query = vi.fn<Query>(async () => []);
    await recordSentReminders(query, [
      { task_id: "t1", offset_key: "-1d", channel: "dm", member_id: "u1", sent_at: "2026-12-18T10:00:00+09:00" },
      { task_id: "t1", offset_key: "-1d", channel: "guild", member_id: "", sent_at: "2026-12-18T10:00:00+09:00" },
    ]);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain("ON CONFLICT DO NOTHING");
    expect(params).toEqual([
      ["t1", "t1"], ["-1d", "-1d"], ["dm", "guild"], ["u1", ""],
      ["2026-12-18T10:00:00+09:00", "2026-12-18T10:00:00+09:00"],
    ]);
  });
});

describe("writeEventIds", () => {
  it("does nothing when there is nothing to write", async () => {
    const query = vi.fn<Query>(async () => []);
    await writeEventIds(query, []);
    expect(query).not.toHaveBeenCalled();
  });

  it("updates activities and tasks with one statement each", async () => {
    const query = vi.fn<Query>(async () => []);
    await writeEventIds(query, [
      { source: "activity", sourceId: "a1", eventId: "tc1" },
      { source: "task", sourceId: "t1", eventId: "tc2" },
      { source: "task", sourceId: "t2", eventId: "tc3" },
    ]);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]![0]).toContain("UPDATE activities");
    expect(query.mock.calls[0]![1]).toEqual([["a1"], ["tc1"]]);
    expect(query.mock.calls[1]![0]).toContain("UPDATE tasks");
    expect(query.mock.calls[1]![1]).toEqual([["t1", "t2"], ["tc2", "tc3"]]);
  });
});
