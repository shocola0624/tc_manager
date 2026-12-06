import { describe, expect, it } from "vitest";
import type { Activity, Attendance, Task } from "../api/types";
import {
  computeNavBadges,
  countUnanswered,
  groupActivitiesByDate,
  monthRows,
  myOpenTasks,
  myStatusByActivity,
  statusOf,
  upcomingActivities,
} from "./homeModel";

function activity(id: string, startsAt: string, extra: Partial<Activity> = {}): Activity {
  return {
    activity_id: id,
    starts_at: startsAt,
    duration_min: 60,
    location: "",
    title: id,
    description: "",
    target: "",
    owner_id: "",
    tasks: "",
    note: "",
    announce_message_id: null,
    is_active: true,
    ...extra,
  };
}

describe("monthRows", () => {
  it("2026年12月(火曜始まり・31日)は5週", () => {
    const rows = monthRows({ year: 2026, month: 11 });
    expect(rows).toHaveLength(35);
    expect(rows[0].getDate()).toBe(29); // 11/29(日)から
    expect(rows[2].getDate()).toBe(1);
  });
  it("日曜始まりの28日の月(2026年2月)は4週", () => {
    expect(monthRows({ year: 2026, month: 1 })).toHaveLength(28);
  });
  it("土曜始まりの31日の月(2025年3月)は6週", () => {
    expect(monthRows({ year: 2025, month: 2 })).toHaveLength(42);
  });
});

describe("groupActivitiesByDate", () => {
  it("無効な活動は除き、同じ日は開始順に並べる", () => {
    const map = groupActivitiesByDate([
      activity("b", "2026-12-09T19:00:00+09:00"),
      activity("a", "2026-12-09T18:00:00+09:00"),
      activity("x", "2026-12-09T20:00:00+09:00", { is_active: false }),
    ]);
    expect(map.get("2026-12-09")?.map((a) => a.activity_id)).toEqual(["a", "b"]);
  });
});

describe("upcomingActivities / 出欠", () => {
  const now = new Date("2026-12-06T12:00:00+09:00");
  const list = [
    activity("past", "2026-12-01T18:00:00+09:00"),
    activity("w", "2026-12-16T18:00:00+09:00"),
    activity("n", "2026-12-09T18:00:00+09:00"),
  ];
  it("これからの活動だけを近い順に返す", () => {
    expect(upcomingActivities(list, now).map((a) => a.activity_id)).toEqual(["n", "w"]);
  });
  it("未回答は出欠の行が無い活動と undecided の合計", () => {
    const rows: Attendance[] = [
      { activity_id: "n", discord_user_id: "me", status: "attending", updated_at: "" },
      { activity_id: "w", discord_user_id: "other", status: "attending", updated_at: "" },
    ];
    const map = myStatusByActivity(rows, "me");
    expect(statusOf(map, "n")).toBe("attending");
    expect(statusOf(map, "w")).toBe("undecided");
    expect(countUnanswered(upcomingActivities(list, now), map)).toBe(1);
  });
});

function task(id: string, dueAt: string, extra: Partial<Task> = {}): Task {
  return {
    task_id: id,
    title: id,
    description: "",
    due_at: dueAt,
    status: "todo",
    visibility: "member",
    related_activity_id: null,
    reminder_offsets: "",
    google_event_id: null,
    is_active: true,
    created_by: "me",
    created_at: "",
    updated_at: "",
    assignees: [{ member_id: "me", label: null }],
    ...extra,
  };
}

describe("myOpenTasks / computeNavBadges", () => {
  const now = new Date("2026-12-06T12:00:00+09:00");
  const tasks = [
    task("late", "2026-12-05T12:00:00+09:00"),
    task("soon", "2026-12-08T12:00:00+09:00"),
    task("done", "2026-12-07T12:00:00+09:00", { status: "done" }),
    task("other", "2026-12-07T12:00:00+09:00", { assignees: [{ member_id: "you", label: null }] }),
  ];
  it("自分の未完了だけを期限順に返す", () => {
    expect(myOpenTasks(tasks, "me").map((t) => t.task_id)).toEqual(["late", "soon"]);
  });
  it("バッジは未回答の活動数・未完了タスク数・期限切れの有無", () => {
    const badges = computeNavBadges([activity("n", "2026-12-09T18:00:00+09:00")], [], tasks, "me", now);
    expect(badges).toEqual({ unanswered: 1, openTasks: 2, hasOverdueTask: true });
  });
});

describe("期限なしのタスク", () => {
  it("myOpenTasks と badges の数に含めない(活動詳細にだけ出す)", () => {
    const base = {
      description: "",
      status: "todo" as const,
      visibility: "member" as const,
      related_activity_id: "a1",
      reminder_offsets: "",
      google_event_id: null,
      is_active: true,
      created_by: "u1",
      created_at: "2026-12-01T00:00:00+09:00",
      updated_at: "2026-12-01T00:00:00+09:00",
      assignees: [{ member_id: "u1", label: null }],
    };
    const tasks = [
      { ...base, task_id: "t1", title: "期限あり", due_at: "2026-12-10T12:00:00+09:00" },
      { ...base, task_id: "t2", title: "鍵を借りる", due_at: null },
    ];

    expect(myOpenTasks(tasks, "u1").map((t) => t.task_id)).toEqual(["t1"]);
  });
});
