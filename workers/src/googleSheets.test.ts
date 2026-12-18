import { describe, expect, it, vi } from "vitest";
import { makeSheetsApi } from "./googleSheets";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const noSleep = async () => {};

describe("makeSheetsApi", () => {
  it("lists the tabs", async () => {
    const fetchImpl = vi.fn(async () =>
      json({ sheets: [{ properties: { sheetId: 5, title: "活動", gridProperties: { rowCount: 1000, columnCount: 26 } } }] }),
    );
    const api = makeSheetsApi("tok", "sheet-id", { fetchImpl: fetchImpl as never, sleep: noSleep });
    expect(await api.listTabs()).toEqual([{ sheetId: 5, title: "活動", rowCount: 1000, columnCount: 26 }]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/spreadsheets/sheet-id?fields=");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
  });

  it("writes values as RAW so that text starting with = is not a formula", async () => {
    const fetchImpl = vi.fn(async () => json({}));
    const api = makeSheetsApi("tok", "id", { fetchImpl: fetchImpl as never, sleep: noSleep });
    await api.write([{ range: "'活動'!A1", values: [["=1+1"]] }]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/values:batchUpdate");
    expect(JSON.parse(init.body as string).valueInputOption).toBe("RAW");
  });

  it("adds missing tabs and grows small ones, in one request", async () => {
    const fetchImpl = vi.fn(async () => json({}));
    const api = makeSheetsApi("tok", "id", { fetchImpl: fetchImpl as never, sleep: noSleep });
    await api.ensureTabs(
      [{ title: "新規", rows: 10, columns: 3 }, { title: "大きい", rows: 1500, columns: 3 }, { title: "足りてる", rows: 5, columns: 3 }],
      [{ sheetId: 1, title: "大きい", rowCount: 1000, columnCount: 26 }, { sheetId: 2, title: "足りてる", rowCount: 1000, columnCount: 26 }],
    );
    expect(fetchImpl).toHaveBeenCalledOnce();
    const requests = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).requests;
    expect(requests).toHaveLength(2);
    expect(requests[0].addSheet.properties.title).toBe("新規");
    expect(requests[1].updateSheetProperties.properties.gridProperties.rowCount).toBe(1700);
  });

  it("does not call the API when there is nothing to clear or create", async () => {
    const fetchImpl = vi.fn(async () => json({}));
    const api = makeSheetsApi("tok", "id", { fetchImpl: fetchImpl as never, sleep: noSleep });
    await api.clear([]);
    await api.ensureTabs([{ title: "a", rows: 1, columns: 1 }], [{ sheetId: 1, title: "a", rowCount: 1000, columnCount: 26 }]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("retries 429 and 5xx up to 3 times, then gives up with the status", async () => {
    const fetchImpl = vi.fn(async () => new Response("busy", { status: 503 }));
    const api = makeSheetsApi("tok", "id", { fetchImpl: fetchImpl as never, sleep: noSleep });
    await expect(api.clear(["a!A1:Z"])).rejects.toThrow("Sheets API 503");
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("recovers when a retry succeeds", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(json({}));
    const api = makeSheetsApi("tok", "id", { fetchImpl: fetchImpl as never, sleep: noSleep });
    await api.clear(["a!A1:Z"]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("does not retry 403", async () => {
    const fetchImpl = vi.fn(async () => new Response("no access", { status: 403 }));
    const api = makeSheetsApi("tok", "id", { fetchImpl: fetchImpl as never, sleep: noSleep });
    await expect(api.clear(["a!A1:Z"])).rejects.toThrow("403");
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
