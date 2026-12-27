// DB → スプレッドシートの読み取り用コピーの「中身の定義」(docs/db-redesign.md §5)。
// タブごとに、SQL(人が読める形に結合済み)と列の見出し・表示形式を持つ。
// ID は突合せ用に右端へ残す。資格情報・トークンは含めない。

export type Row = Record<string, unknown>;

export interface Column {
  header: string;
  key: string;
  format?: (value: unknown) => string;
}

export interface TabDef {
  name: string;
  sql: string;
  columns: Column[];
}

const text = (v: unknown): string => (v == null ? "" : String(v));
const yesNo = (v: unknown): string => (v ? "はい" : "いいえ");
const labels = (map: Record<string, string>) => (v: unknown): string => map[text(v)] ?? text(v);

// 画面(frontend の ja.json)と同じ呼び方に揃える。
const ROLE = labels({ admin: "幹部", officer: "運営チーム", member: "部員" });
const CATEGORY = labels({
  dripper: "ドリッパー", grinder: "グラインダー", scale: "スケール", kettle: "電気ケトル", pot: "ドリップポット",
  scoop: "スクープ", thermometer: "温度計", server: "サーバー", other: "その他",
});
const STORAGE = labels({ clubroom: "部室保管", owner: "個人保管", other: "その他" });
const RSVP = labels({ attending: "出席", absent: "欠席", undecided: "未定" });
const TASK_STATUS = labels({ todo: "未着手", doing: "対応中", done: "完了" });
const VISIBILITY = labels({ admin: "幹部のみ", officer: "運営チーム以上", member: "全員" });

/** 日時は日本時間の「2026-12-20 13:30」形式の文字列にして SQL 側で作る(タイムゾーンのずれを避ける)。 */
const jstText = (column: string) => `to_char(${column} AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI')`;

/** backend/db/adapters.py の join_target と同じ規則。 */
export function joinTarget(participants: unknown, note: unknown): string {
  const n = text(note);
  if (!participants) return n;
  return n ? `イベント参加者、${n}` : "イベント参加者";
}

const ACTIVITY_LABEL = `a.title || '(' || ${jstText("a.starts_at")} || ')'`;

export const TABS: TabDef[] = [
  {
    name: "ユーザー",
    sql: `SELECT name, role, is_active, discord_user_id FROM users WHERE NOT is_system ORDER BY name, discord_user_id`,
    columns: [
      { header: "名前", key: "name" },
      { header: "役割", key: "role", format: ROLE },
      { header: "有効", key: "is_active", format: yesNo },
      { header: "ユーザーID", key: "discord_user_id" },
    ],
  },
  {
    name: "持ち物",
    sql: `SELECT i.name, i.maker, i.category, i.quantity, i.storage, u.name AS owner, i.note, i.is_active, i.item_id
            FROM items i JOIN users u ON u.discord_user_id = i.owner_id ORDER BY u.name, i.name, i.item_id`,
    columns: [
      { header: "名前", key: "name" },
      { header: "メーカー", key: "maker" },
      { header: "カテゴリー", key: "category", format: CATEGORY },
      { header: "個数", key: "quantity" },
      { header: "保管場所", key: "storage", format: STORAGE },
      { header: "持ち主", key: "owner" },
      { header: "メモ", key: "note" },
      { header: "有効", key: "is_active", format: yesNo },
      { header: "持ち物ID", key: "item_id" },
    ],
  },
  {
    name: "活動",
    sql: `SELECT ${jstText("a.starts_at")} AS starts_at, a.duration_min, a.location, a.title, a.description,
                 a.target_participants, a.target_note, u.name AS owner, a.note, a.is_active, a.activity_id
            FROM activities a JOIN users u ON u.discord_user_id = a.owner_id ORDER BY a.starts_at, a.activity_id`,
    columns: [
      { header: "開始", key: "starts_at" },
      { header: "時間(分)", key: "duration_min" },
      { header: "場所", key: "location" },
      { header: "タイトル", key: "title" },
      { header: "内容", key: "description" },
      { header: "対象者", key: "target" },
      { header: "責任者", key: "owner" },
      { header: "メモ", key: "note" },
      { header: "有効", key: "is_active", format: yesNo },
      { header: "活動ID", key: "activity_id" },
    ],
  },
  {
    name: "出欠",
    sql: `SELECT ${ACTIVITY_LABEL} AS activity, u.name AS member, r.status, ${jstText("r.updated_at")} AS updated_at,
                 r.activity_id, r.discord_user_id
            FROM rsvps r JOIN activities a ON a.activity_id = r.activity_id
            JOIN users u ON u.discord_user_id = r.discord_user_id
           ORDER BY a.starts_at, a.activity_id, u.name, r.discord_user_id`,
    columns: [
      { header: "活動", key: "activity" },
      { header: "名前", key: "member" },
      { header: "出欠", key: "status", format: RSVP },
      { header: "更新", key: "updated_at" },
      { header: "活動ID", key: "activity_id" },
      { header: "ユーザーID", key: "discord_user_id" },
    ],
  },
  {
    name: "出席確認",
    sql: `SELECT ${ACTIVITY_LABEL} AS activity, u.name AS member, c.present, b.name AS checked_by,
                 ${jstText("c.checked_at")} AS checked_at, c.activity_id, c.discord_user_id
            FROM attendance_checks c JOIN activities a ON a.activity_id = c.activity_id
            JOIN users u ON u.discord_user_id = c.discord_user_id
            JOIN users b ON b.discord_user_id = c.checked_by
           ORDER BY a.starts_at, a.activity_id, u.name, c.discord_user_id`,
    columns: [
      { header: "活動", key: "activity" },
      { header: "名前", key: "member" },
      { header: "来た", key: "present", format: yesNo },
      { header: "確認した人", key: "checked_by" },
      { header: "確認日時", key: "checked_at" },
      { header: "活動ID", key: "activity_id" },
      { header: "ユーザーID", key: "discord_user_id" },
    ],
  },
  {
    name: "活動の持ち物",
    sql: `SELECT ${ACTIVITY_LABEL} AS activity, COALESCE(i.name, ai.custom_name) AS item, ai.quantity,
                 s.name AS assignee, ai.activity_id, ai.item_id
            FROM activity_items ai JOIN activities a ON a.activity_id = ai.activity_id
            LEFT JOIN items i ON i.item_id = ai.item_id
            LEFT JOIN users s ON s.discord_user_id = ai.assignee_id
           ORDER BY a.starts_at, a.activity_id, item, ai.id`,
    columns: [
      { header: "活動", key: "activity" },
      { header: "持ち物", key: "item" },
      { header: "個数", key: "quantity" },
      { header: "持ってくる人", key: "assignee" },
      { header: "活動ID", key: "activity_id" },
      { header: "持ち物ID", key: "item_id" },
    ],
  },
  {
    name: "予算",
    sql: `SELECT ${ACTIVITY_LABEL} AS activity, b.label, b.amount_jpy, b.is_active, b.budget_item_id, b.activity_id
            FROM budget_lines b JOIN activities a ON a.activity_id = b.activity_id
           ORDER BY a.starts_at, a.activity_id, b.budget_item_id`,
    columns: [
      { header: "活動", key: "activity" },
      { header: "項目", key: "label" },
      { header: "金額(円)", key: "amount_jpy" },
      { header: "有効", key: "is_active", format: yesNo },
      { header: "予算ID", key: "budget_item_id" },
      { header: "活動ID", key: "activity_id" },
    ],
  },
  {
    name: "買い物",
    sql: `SELECT ${ACTIVITY_LABEL} AS activity, s.label, s.quantity, s.unit_price_jpy, s.amount_jpy, s.purchased,
                 u.name AS assignee, s.is_active, s.budget_item_id, s.activity_id
            FROM shopping_lines s JOIN activities a ON a.activity_id = s.activity_id
            LEFT JOIN users u ON u.discord_user_id = s.assignee_id
           ORDER BY a.starts_at, a.activity_id, s.budget_item_id`,
    columns: [
      { header: "活動", key: "activity" },
      { header: "品名", key: "label" },
      { header: "個数", key: "quantity" },
      { header: "単価(円)", key: "unit_price_jpy" },
      { header: "金額(円)", key: "amount_jpy" },
      { header: "購入済み", key: "purchased", format: yesNo },
      { header: "担当", key: "assignee" },
      { header: "有効", key: "is_active", format: yesNo },
      { header: "買い物ID", key: "budget_item_id" },
      { header: "活動ID", key: "activity_id" },
    ],
  },
  {
    name: "タスク",
    sql: `SELECT t.title, t.description, ${jstText("t.due_at")} AS due_at, t.status, t.visibility,
                 (SELECT string_agg(COALESCE(u.name, ta.label), '、' ORDER BY ta.id)
                    FROM task_assignees ta LEFT JOIN users u ON u.discord_user_id = ta.member_id
                   WHERE ta.task_id = t.task_id) AS assignees,
                 (SELECT ${ACTIVITY_LABEL} FROM activities a WHERE a.activity_id = t.related_activity_id) AS activity,
                 t.is_active, t.task_id
            FROM tasks t ORDER BY t.due_at NULLS LAST, t.task_id`,
    columns: [
      { header: "タスク", key: "title" },
      { header: "内容", key: "description" },
      { header: "期限", key: "due_at" },
      { header: "状態", key: "status", format: TASK_STATUS },
      { header: "公開範囲", key: "visibility", format: VISIBILITY },
      { header: "担当", key: "assignees" },
      { header: "関連する活動", key: "activity" },
      { header: "有効", key: "is_active", format: yesNo },
      { header: "タスクID", key: "task_id" },
    ],
  },
];

/** 活動タブだけ、2列(対象者の有無とメモ)を1列にまとめる必要があるので、行の整形はここで行う。 */
export function toCells(tab: TabDef, row: Row): string[] {
  const source = tab.name === "活動" ? { ...row, target: joinTarget(row.target_participants, row.target_note) } : row;
  return tab.columns.map((c) => (c.format ?? text)(source[c.key]));
}
