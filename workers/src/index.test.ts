import { afterEach, describe, expect, it, vi } from "vitest";
import { run } from "./index";
import type { Query } from "./db";
import type { Env } from "./types";

const env: Env = {
  DATABASE_URL: "postgresql://unused",
  DISCORD_BOT_TOKEN: "bot",
  DISCORD_TASK_CHANNEL_ADMIN_ID: "ch-admin",
  DISCORD_TASK_CHANNEL_OFFICER_ID: "ch-officer",
  DISCORD_TASK_CHANNEL_MEMBER_ID: "ch-member",
};

afterEach(() => vi.unstubAllGlobals());

/** SQL の中身で答えを振り分ける偽の DB。書き込み(INSERT)は記録する。 */
function fakeDb(data: { tasks?: object[]; assignees?: object[]; log?: object[] }) {
  const writes: { sql: string; params?: unknown[] }[] = [];
  const query: Query = async (sql, params) => {
    if (sql.includes("INSERT INTO reminder_log")) {
      writes.push({ sql, params });
      return [];
    }
    if (sql.includes("FROM tasks")) return (data.tasks ?? []) as never;
    if (sql.includes("FROM task_assignees")) return (data.assignees ?? []) as never;
    if (sql.includes("FROM reminder_log")) return (data.log ?? []) as never;
    throw new Error(`unexpected query: ${sql}`);
  };
  return { query, writes };
}

const dueSoonTask = () => ({
  task_id: "t1", title: "買い出し", description: "", status: "todo", visibility: "member",
  due_at: new Date(Date.now() + 60 * 60_000).toISOString(), related_activity_id: null,
  reminder_offsets: "-2h", google_event_id: null, is_active: true,
});

describe("run", () => {
  it("does nothing when there is nothing due (and skips the calendar without a calendar id)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { query, writes } = fakeDb({});
    await run(env, query);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it("sends a due reminder and records it in the DB", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { query, writes } = fakeDb({
      tasks: [dueSoonTask()],
      assignees: [{ task_id: "t1", member_id: "u1", label: null }],
    });
    await run(env, query);
    expect(fetchMock).toHaveBeenCalled();
    expect(writes).toHaveLength(1);
    const params = writes[0]!.params as string[][];
    expect(params[0]).toContain("t1");
    expect(params[1]).toEqual(Array(params[0]!.length).fill("-2h"));
  });

  it("does not send again once the reminder is already logged", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { query, writes } = fakeDb({
      tasks: [dueSoonTask()],
      assignees: [{ task_id: "t1", member_id: "u1", label: null }],
      log: [
        { task_id: "t1", offset_key: "-2h", channel: "dm", member_id: "u1", sent_at: "x" },
        { task_id: "t1", offset_key: "-2h", channel: "guild", member_id: "", sent_at: "x" },
      ],
    });
    await run(env, query);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it("reports a DB failure as a failed run instead of swallowing it", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const query: Query = async () => {
      throw new Error("connection refused");
    };
    await expect(run(env, query)).rejects.toThrow("finished with errors");
  });
});
