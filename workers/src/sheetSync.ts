// DB → スプレッドシートの読み取り用コピー(docs/db-redesign.md §5)。
//
// 手順: ロック → 一貫した読み取り(1トランザクション)→ タブの用意 → 書き込み →
//       余った古い行・列のクリア → 最終同期時刻(すべて成功したときだけ)→ 記録。
// 「書いてから余りを消す」順なので、途中で失敗してもシートが空になることはない。
// シートの手修正は DB へ戻らない(一方向)。

import type { Query, SnapshotQuery } from "./db";
import type { SheetsApi } from "./googleSheets";
import { TABS, toCells, type Row, type TabDef } from "./sheetTabs";

export const STATUS_TAB = "同期状況";
/** この時間を過ぎた「実行中」は、異常終了とみなして解く。 */
export const LOCK_MINUTES = 10;

export interface BuiltTab {
  name: string;
  /** 見出し行を含む。 */
  values: string[][];
  columns: number;
}

export function buildTab(tab: TabDef, rows: Row[]): BuiltTab {
  const values = [tab.columns.map((c) => c.header), ...rows.map((r) => toCells(tab, r))];
  return { name: tab.name, values, columns: tab.columns.length };
}

/** 1 → A, 26 → Z, 27 → AA */
export function columnLetter(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

const quote = (name: string) => `'${name.replace(/'/g, "''")}'`;

/** 書いた範囲の下と右に残っている、前回の内容を消すための範囲。 */
export function leftoverRanges(tab: BuiltTab): string[] {
  const rows = tab.values.length;
  return [`${quote(tab.name)}!A${rows + 1}:Z`, `${quote(tab.name)}!${columnLetter(tab.columns + 1)}1:Z`];
}

const jstNow = (now: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(now);

export function statusValues(now: Date, counts: Record<string, number>): string[][] {
  return [
    ["最終同期", jstNow(now)],
    ["このシートは DB の読み取り用コピーです", "直接編集しても、次の同期(毎時)で上書きされます"],
    ...Object.entries(counts).map(([name, n]) => [name, String(n)]),
  ];
}

export interface SyncDeps {
  snapshot: SnapshotQuery;
  sheets: SheetsApi;
  now?: () => Date;
}

/** DB を読んでシートへ書く。成功したら、タブごとの行数を返す。 */
export async function syncToSheet({ snapshot, sheets, now = () => new Date() }: SyncDeps): Promise<Record<string, number>> {
  const results = await snapshot(TABS.map((t) => t.sql));
  const built = TABS.map((tab, i) => buildTab(tab, results[i] ?? []));
  const counts = Object.fromEntries(built.map((b) => [b.name, b.values.length - 1]));

  const existing = await sheets.listTabs();
  await sheets.ensureTabs(
    [...built.map((b) => ({ title: b.name, rows: b.values.length, columns: b.columns })), { title: STATUS_TAB, rows: 3 + built.length, columns: 2 }],
    existing,
  );

  await sheets.write(built.map((b) => ({ range: `${quote(b.name)}!A1`, values: b.values })));
  await sheets.clear(built.flatMap(leftoverRanges));

  // ここまで全部成功したときだけ、最終同期時刻を進める。
  const status = statusValues(now(), counts);
  await sheets.write([{ range: `${quote(STATUS_TAB)}!A1`, values: status }]);
  await sheets.clear([`${quote(STATUS_TAB)}!A${status.length + 1}:Z`]);
  return counts;
}

// ---- 実行記録(sync_runs)・二重実行の防止・通知の判定 ----

/** 異常終了して「実行中」のまま残った行を失敗にし、実行中の行が無ければ1行足してその id を返す。取れなければ null。 */
export async function acquireLock(query: Query): Promise<number | null> {
  await query(
    `UPDATE sync_runs SET status = 'failed', finished_at = now(), error = '異常終了(時間切れ)'
      WHERE status = 'running' AND started_at <= now() - make_interval(mins => $1)`,
    [LOCK_MINUTES],
  );
  const rows = await query(
    `INSERT INTO sync_runs (status)
     SELECT 'running' WHERE NOT EXISTS (SELECT 1 FROM sync_runs WHERE status = 'running')
     RETURNING id`,
  );
  return rows.length > 0 ? Number(rows[0]!.id) : null;
}

export async function finishRun(
  query: Query,
  id: number,
  result: { ok: true; counts: Record<string, number> } | { ok: false; error: string },
): Promise<void> {
  await query(
    `UPDATE sync_runs SET status = $2, finished_at = now(), row_counts = $3::jsonb, error = $4 WHERE id = $1`,
    [id, result.ok ? "success" : "failed", result.ok ? JSON.stringify(result.counts) : null, result.ok ? null : result.error.slice(0, 500)],
  );
}

/** 新しい順に、終わった実行の結果を最大4件。 */
export async function recentResults(query: Query): Promise<("success" | "failed")[]> {
  const rows = await query(`SELECT status FROM sync_runs WHERE status IN ('success', 'failed') ORDER BY id DESC LIMIT 4`);
  return rows.map((r) => r.status as "success" | "failed");
}

/** 連続3回目の失敗で1回だけ「失敗」、3回以上失敗したあとの最初の成功で1回だけ「復旧」。 */
export function decideNotice(results: ("success" | "failed")[]): "failure" | "recovery" | null {
  const [a, b, c, d] = results;
  if (a === "failed" && b === "failed" && c === "failed" && d !== "failed") return "failure";
  if (a === "success" && b === "failed" && c === "failed" && d === "failed") return "recovery";
  return null;
}

export interface RunDeps extends SyncDeps {
  query: Query;
  /** 管理者用チャンネルへの通知。 */
  notify: (message: string) => Promise<void>;
}

/** ロックを取って同期し、結果を記録し、必要なら通知する。失敗は握りつぶさず、最後に投げ直す。 */
export async function runSheetSync(deps: RunDeps): Promise<void> {
  const id = await acquireLock(deps.query);
  if (id === null) {
    console.log("sheet sync: skipped (another run is in progress)");
    return;
  }
  let failure: unknown = null;
  try {
    const counts = await syncToSheet(deps);
    await finishRun(deps.query, id, { ok: true, counts });
    console.log(`sheet sync: ok ${JSON.stringify(counts)}`);
  } catch (error) {
    failure = error;
    const message = error instanceof Error ? error.message : String(error);
    await finishRun(deps.query, id, { ok: false, error: message });
    console.error(`sheet sync: failed: ${message}`);
  }

  try {
    const notice = decideNotice(await recentResults(deps.query));
    if (notice === "failure") {
      const reason = failure instanceof Error ? failure.message : String(failure);
      await deps.notify(`スプレッドシートへの同期が3回連続で失敗しています。アプリは動いています。シートは最大で3時間以上前の内容です。\n原因: ${reason.slice(0, 200)}`);
    } else if (notice === "recovery") {
      await deps.notify("スプレッドシートへの同期が復旧しました。");
    }
  } catch (error) {
    console.error(`sheet sync: notification failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (failure) throw failure;
}
