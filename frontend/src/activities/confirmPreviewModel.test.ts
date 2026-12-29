import { describe, expect, it } from "vitest";
import { contentLength, parsePreview } from "./confirmPreviewModel";

describe("parsePreview", () => {
  it("見出しとメンションを分ける", () => {
    expect(parsePreview("## 1.イベント名\n### 資材\n紙コップ <@u1>", { u1: "山田" })).toEqual([
      { kind: "heading", parts: [{ text: "1.イベント名", mention: false }] },
      { kind: "subheading", parts: [{ text: "資材", mention: false }] },
      {
        kind: "text",
        parts: [
          { text: "紙コップ ", mention: false },
          { text: "@山田", mention: true },
        ],
      },
    ]);
  });

  it("名前が分からないメンションは ID のまま出す", () => {
    expect(parsePreview("<@x9>", {})[0].parts).toEqual([{ text: "@x9", mention: true }]);
  });
});

describe("contentLength", () => {
  it("絵文字は1字と数える", () => {
    expect(contentLength("豆☕🫘")).toBe(3);
  });
});
