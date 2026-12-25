import { describe, expect, it, vi } from "vitest";
import type { Query, SnapshotQuery } from "./db";
import type { SheetsApi } from "./googleSheets";
import {
  buildTab,
  columnLetter,
  decideNotice,
  leftoverRanges,
  runSheetSync,
  STATUS_TAB,
  statusValues,
  syncToSheet,
} from "./sheetSync";
import { TABS } from "./sheetTabs";

function fakeSheets(overrides: Partial<SheetsApi> = {}) {
  const calls: string[] = [];
  const written: { range: string; values: string[][] }[] = [];
  const api: SheetsApi = {
    listTabs: async () => [],
    ensureTabs: async () => void calls.push("ensure"),
    write: async (data) => {
      calls.push(data.some((d) => d.range.startsWith(`'${STATUS_TAB}'`)) ? "write-status" : "write");
      written.push(...data);
    },
    clear: async () => void calls.push("clear"),
    ...overrides,
  };
  return { api, calls, written };
}

const emptySnapshot: SnapshotQuery = async (sqls) => sqls.map(() => []);

describe("columnLetter", () => {
  it("counts like a spreadsheet", () => {
    expect([1, 2, 26, 27, 28].map(columnLetter)).toEqual(["A", "B", "Z", "AA", "AB"]);
  });
});

describe("buildTab", () => {
  it("puts the header first and shows codes the way the app does", () => {
    const users = TABS.find((t) => t.name === "ユーザー")!;
    const tab = buildTab(users, [{ name: "山田 太郎", role: "officer", is_active: true, discord_user_id: "111" }]);
    expect(tab.values).toEqual([
      ["名前", "役割", "有効", "ユーザーID"],
      ["山田 太郎", "運営チーム", "はい", "111"],
    ]);
  });

  it("joins the target of an activity the same way the app does", () => {
    const activities = TABS.find((t) => t.name === "活動")!;
    const row = {
      starts_at: "2026-12-20 13:30", duration_min: 150, location: "部室", title: "抽出会", description: "",
      target_participants: true, target_note: "見学者", owner: "山田 太郎", note: "", is_active: true, activity_id: "a1",
    };
    const cells = buildTab(activities, [row]).values[1]!;
    expect(cells[5]).toBe("イベント参加者、見学者");
  });

  it("writes null as an empty cell", () => {
    const items = TABS.find((t) => t.name === "持ち物")!;
    const cells = buildTab(items, [{ name: "V60", maker: null, category: "dripper", quantity: 1, storage: "clubroom",
      owner: "サークル", note: null, is_active: true, item_id: "i1" }]).values[1]!;
    expect(cells).toEqual(["V60", "", "ドリッパー", "1", "部室保管", "サークル", "", "はい", "i1"]);
  });
});

describe("leftoverRanges", () => {
  it("clears below and to the right of what was written", () => {
    const tab = { name: "出欠", values: [["a", "b"], ["1", "2"], ["3", "4"]], columns: 2 };
    expect(leftoverRanges(tab)).toEqual(["'出欠'!A4:Z", "'出欠'!C1:Z"]);
  });
});

describe("TABS", () => {
  it("has the same number of headers as the sheet columns it reads, and no secrets", () => {
    for (const tab of TABS) {
      expect(new Set(tab.columns.map((c) => c.header)).size).toBe(tab.columns.length);
      expect(tab.sql).not.toMatch(/token|secret|password|google_event_id|announce_message_id/i);
    }
  });
});

describe("syncToSheet", () => {
  it("writes first, clears leftovers after, and updates the sync time last", async () => {
    const { api, calls, written } = fakeSheets();
    const counts = await syncToSheet({ snapshot: emptySnapshot, sheets: api, now: () => new Date("2026-12-19T00:05:00Z") });
    expect(calls).toEqual(["ensure", "write", "clear", "write-status", "clear"]);
    expect(Object.keys(counts)).toEqual(TABS.map((t) => t.name));
    const status = written.find((w) => w.range.startsWith(`'${STATUS_TAB}'`))!;
    expect(status.values[0]).toEqual(["最終同期", "2026-12-19 09:05"]);
  });

  it("reads everything in one snapshot", async () => {
    const snapshot = vi.fn(emptySnapshot);
    await syncToSheet({ snapshot, sheets: fakeSheets().api });
    expect(snapshot).toHaveBeenCalledTimes(1);
    expect(snapshot.mock.calls[0]![0]).toHaveLength(TABS.length);
  });

  it("does not advance the last-sync time when writing fails", async () => {
    const { api, written } = fakeSheets({
      write: async (data) => {
        if (!data.some((d) => d.range.startsWith(`'${STATUS_TAB}'`))) throw new Error("Sheets API 500");
        written.push(...data);
      },
    });
    await expect(syncToSheet({ snapshot: emptySnapshot, sheets: api })).rejects.toThrow("Sheets API 500");
    expect(written).toEqual([]);
  });
});

describe("statusValues", () => {
  it("lists the row count of each tab", () => {
    expect(statusValues(new Date("2026-12-19T00:00:00Z"), { 活動: 3 }).at(-1)).toEqual(["活動", "3"]);
  });
});

describe("decideNotice (newest first)", () => {
  it("notifies once, on the first failure", () => {
    expect(decideNotice(["failed"])).toBe("failure");
    expect(decideNotice(["failed", "success"])).toBe("failure");
    expect(decideNotice(["failed", "failed"])).toBeNull();
  });
  it("notifies recovery once, on the first success after a failure", () => {
    expect(decideNotice(["success", "failed"])).toBe("recovery");
    expect(decideNotice(["success", "success"])).toBeNull();
    expect(decideNotice(["success"])).toBeNull();
  });
});

/** sync_runs の動きだけをまねる偽の DB。 */
function fakeRuns(history: ("success" | "failed")[] = [], lockTaken = false) {
  const finished: unknown[][] = [];
  const results = [...history];
  const query: Query = async (sql, params) => {
    if (sql.startsWith("UPDATE sync_runs SET status = 'failed'")) return [];
    if (sql.includes("INSERT INTO sync_runs")) return lockTaken ? [] : [{ id: "7" }];
    if (sql.includes("UPDATE sync_runs SET status = $2")) {
      finished.push(params!);
      results.unshift(params![1] as "success" | "failed");
      return [];
    }
    if (sql.includes("SELECT status FROM sync_runs")) return results.slice(0, 4).map((status) => ({ status }));
    throw new Error(`unexpected query: ${sql}`);
  };
  return { query, finished };
}

describe("runSheetSync", () => {
  it("skips when another run holds the lock", async () => {
    const { query, finished } = fakeRuns([], true);
    const snapshot = vi.fn(emptySnapshot);
    await runSheetSync({ query, snapshot, sheets: fakeSheets().api, notify: vi.fn() });
    expect(snapshot).not.toHaveBeenCalled();
    expect(finished).toEqual([]);
  });

  it("records success without notifying", async () => {
    const { query, finished } = fakeRuns(["success"]);
    const notify = vi.fn();
    await runSheetSync({ query, snapshot: emptySnapshot, sheets: fakeSheets().api, notify });
    expect(finished[0]![1]).toBe("success");
    expect(notify).not.toHaveBeenCalled();
  });

  it("records the failure, notifies on the first one, and still throws", async () => {
    const { query, finished } = fakeRuns(["success"]);
    const notify = vi.fn(async (_message: string) => {});
    const sheets = fakeSheets({ listTabs: async () => { throw new Error("Sheets API 403: no access"); } }).api;
    await expect(runSheetSync({ query, snapshot: emptySnapshot, sheets, notify })).rejects.toThrow("403");
    expect(finished[0]![1]).toBe("failed");
    expect(notify).toHaveBeenCalledOnce();
    expect(String(notify.mock.calls[0]![0])).toContain("失敗しました");
  });

  it("does not notify again while the failure continues", async () => {
    const { query } = fakeRuns(["failed"]);
    const notify = vi.fn(async (_message: string) => {});
    const sheets = fakeSheets({ listTabs: async () => { throw new Error("Sheets API 403"); } }).api;
    await expect(runSheetSync({ query, snapshot: emptySnapshot, sheets, notify })).rejects.toThrow("403");
    expect(notify).not.toHaveBeenCalled();
  });

  it("notifies the recovery once", async () => {
    const { query } = fakeRuns(["failed"]);
    const notify = vi.fn(async (_message: string) => {});
    await runSheetSync({ query, snapshot: emptySnapshot, sheets: fakeSheets().api, notify });
    expect(String(notify.mock.calls[0]![0])).toContain("復旧");
  });

  it("does not fail the sync when the notification itself fails", async () => {
    const { query } = fakeRuns(["failed"]);
    await expect(
      runSheetSync({ query, snapshot: emptySnapshot, sheets: fakeSheets().api, notify: async () => { throw new Error("discord down"); } }),
    ).resolves.toBeUndefined();
  });
});
