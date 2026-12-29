/** Discord の本文を、画面で見せるための形に分ける。見出し(## / ###)とメンションだけを解釈する。 */
export interface PreviewPart {
  text: string;
  mention: boolean;
}

export interface PreviewLine {
  kind: "heading" | "subheading" | "text";
  parts: PreviewPart[];
}

export function parsePreview(content: string, names: Record<string, string>): PreviewLine[] {
  return content.split("\n").map((line) => {
    const heading = /^(##|###) (.*)$/.exec(line);
    const kind = heading ? (heading[1] === "##" ? "heading" : "subheading") : "text";
    const body = heading ? heading[2] : line;
    // split の奇数番目が、括弧で取り出したメンションの ID になる
    const parts = body
      .split(/<@(\w+)>/)
      .map((text, index) =>
        index % 2 === 1
          ? { text: `@${names[text] ?? text}`, mention: true }
          : { text, mention: false },
      )
      .filter((part) => part.text !== "");
    return { kind, parts };
  });
}

/** Discord の文字数の数え方に合わせ、サロゲートペア(絵文字など)は1字と数える。 */
export function contentLength(content: string): number {
  return [...content].length;
}
