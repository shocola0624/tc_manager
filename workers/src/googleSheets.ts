// Google Sheets API v4 への薄い REST 呼び出し。書き出し専用(読み取りはタブの一覧だけ)。
// 5xx・429 は指数バックオフで最大3回リトライする(docs/db-redesign.md §5.3)。

const BASE = "https://sheets.googleapis.com/v4/spreadsheets";

export interface TabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface TabSpec {
  title: string;
  rows: number;
  columns: number;
}

export interface SheetsApi {
  listTabs(): Promise<TabInfo[]>;
  /** 足りないタブを作り、行・列が足りないタブは広げる。 */
  ensureTabs(specs: TabSpec[], existing: TabInfo[]): Promise<void>;
  write(data: { range: string; values: string[][] }[]): Promise<void>;
  clear(ranges: string[]): Promise<void>;
}

export interface SheetsApiOptions {
  fetchImpl?: typeof fetch;
  /** リトライの待ち時間(ミリ秒)。テストでは 0 にする。 */
  sleep?: (ms: number) => Promise<void>;
}

const RETRY_DELAYS_MS = [1000, 3000, 9000];

export function makeSheetsApi(accessToken: string, spreadsheetId: string, options: SheetsApiOptions = {}): SheetsApi {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const root = `${BASE}/${encodeURIComponent(spreadsheetId)}`;

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const response = await fetchImpl(`${root}${path}`, {
        ...init,
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
      });
      if (response.ok) return (await response.json()) as T;
      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]!);
        continue;
      }
      const body = (await response.text()).slice(0, 300);
      throw new Error(`Sheets API ${response.status}: ${body}`);
    }
  }

  const post = (path: string, body: unknown) => call<unknown>(path, { method: "POST", body: JSON.stringify(body) });

  return {
    async listTabs() {
      const result = await call<{
        sheets?: { properties: { sheetId: number; title: string; gridProperties?: { rowCount?: number; columnCount?: number } } }[];
      }>("?fields=sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))");
      return (result.sheets ?? []).map(({ properties: p }) => ({
        sheetId: p.sheetId,
        title: p.title,
        rowCount: p.gridProperties?.rowCount ?? 0,
        columnCount: p.gridProperties?.columnCount ?? 0,
      }));
    },

    async ensureTabs(specs, existing) {
      const requests: unknown[] = [];
      for (const spec of specs) {
        // 余裕を持って作る(行は +200、列は最低 26)。
        const rowCount = spec.rows + 200;
        const columnCount = Math.max(spec.columns, 26);
        const found = existing.find((t) => t.title === spec.title);
        if (!found) {
          requests.push({ addSheet: { properties: { title: spec.title, gridProperties: { rowCount, columnCount } } } });
        } else if (found.rowCount < spec.rows || found.columnCount < spec.columns) {
          requests.push({
            updateSheetProperties: {
              properties: {
                sheetId: found.sheetId,
                gridProperties: {
                  rowCount: Math.max(found.rowCount, rowCount),
                  columnCount: Math.max(found.columnCount, columnCount),
                },
              },
              fields: "gridProperties.rowCount,gridProperties.columnCount",
            },
          });
        }
      }
      if (requests.length > 0) await post(":batchUpdate", { requests });
    },

    async write(data) {
      // RAW: 「=」や「+」で始まる文字を数式として解釈させない。
      await post("/values:batchUpdate", { valueInputOption: "RAW", data });
    },

    async clear(ranges) {
      if (ranges.length > 0) await post("/values:batchClear", { ranges });
    },
  };
}
