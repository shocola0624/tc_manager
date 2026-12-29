// バックエンドの Pydantic モデルに対応する型(手書き)。フィールド名は API の JSON と
// 同じ snake_case のまま揃え、変換レイヤーを挟まない。

export type Role = "admin" | "officer" | "member";
export type Category =
  | "dripper"
  | "grinder"
  | "scale"
  | "kettle"
  | "pot"
  | "scoop"
  | "thermometer"
  | "server"
  | "other";
export type Storage = "clubroom" | "owner" | "other";
export type AttendanceStatus = "attending" | "absent" | "undecided";
export type AssignmentAction = "add" | "remove";
export type TaskStatus = "todo" | "doing" | "done";

// items.owner_id / assignments.assignee_id で「個人ではなくサークル所有」を表す特別値
export const CIRCLE_OWNER_ID = "CIRCLE";

export interface User {
  discord_user_id: string;
  name: string;
  role: Role;
  is_active: boolean;
  locale: string;
  registered_at: string | null;
  grade: string;
  name_kana: string;
}

export interface Item {
  item_id: string;
  owner_id: string;
  name: string;
  maker: string;
  category: Category;
  storage: Storage;
  note: string;
  /** 同一品の個数(空欄は 1。sheets/schemas/items.py) */
  quantity: number;
  is_active: boolean;
}

// routers/items_schemas.py の ItemCreateRequest に対応
export interface ItemCreateRequest {
  name: string;
  maker: string;
  category: Category;
  storage: Storage;
  note: string;
  quantity?: number;
  owner_id?: string;
}

// routers/items_schemas.py の ItemBulkEntry / ItemBulkCreateRequest に対応
export interface ItemBulkEntry {
  name: string;
  maker: string;
  category: Category;
  storage: Storage;
  note: string;
  quantity: number;
}

export interface ItemBulkCreateRequest {
  items: ItemBulkEntry[];
  owner_id?: string;
}

// routers/items_schemas.py の ItemUpdateRequest に対応
export interface ItemUpdateRequest {
  name?: string;
  maker?: string;
  category?: Category;
  storage?: Storage;
  note?: string;
  quantity?: number;
}

export interface Activity {
  activity_id: string;
  starts_at: string;
  duration_min: number;
  location: string;
  title: string;
  description: string;
  target: string;
  owner_id: string;
  tasks: string;
  note: string;
  announce_message_id: string | null;
  is_active: boolean;
}

// routers/activities_schemas.py の ActivityCreateRequest に対応
export interface ActivityCreateRequest {
  starts_at: string;
  duration_min: number;
  location: string;
  title: string;
  description: string;
  target: string;
  owner_id: string;
  tasks: string;
  note: string;
}

// routers/activities_schemas.py の ActivityUpdateRequest に対応
export interface ActivityUpdateRequest {
  starts_at?: string;
  duration_min?: number;
  location?: string;
  title?: string;
  description?: string;
  target?: string;
  owner_id?: string;
  tasks?: string;
  note?: string;
}

// sheets/schemas/budget_items.py の BudgetItem に対応。予算は「豆 1000円」のような
// 自由記述ラベル+金額を複数持てるよう、単一の budget_jpy ではなくこの一覧で表す。
export interface BudgetItem {
  budget_item_id: string;
  activity_id: string;
  label: string;
  /** その行の合計金額(単価と個数が分かる行は unit_price_jpy × quantity)。 */
  amount_jpy: number;
  is_active: boolean;
  quantity: number;
  unit_price_jpy: number | null;
  purchased: boolean;
  /** 買い出しの担当者(discord_user_id)。未定は空文字。 */
  assignee_id: string;
}

// routers/budget_items_schemas.py の BudgetItemCreateRequest に対応。
// 単価+個数で送れば合計はサーバーが計算する。単価がなければ amount_jpy が必須。
export interface BudgetItemCreateRequest {
  activity_id: string;
  label: string;
  amount_jpy?: number;
  unit_price_jpy?: number;
  quantity?: number;
  assignee_id?: string;
  /** すでに買った物を記録するとき true */
  purchased?: boolean;
}

export interface BudgetItemUpdateRequest {
  purchased?: boolean;
  assignee_id?: string;
  quantity?: number;
}

// sheets/schemas/shopping_presets.py の ShoppingPreset に対応
export interface ShoppingPreset {
  preset_id: string;
  label: string;
  unit_price_jpy: number;
  default_quantity: number;
  is_active: boolean;
}

// sheets/schemas/task_presets.py の TaskPreset に対応。due_offset_days が null なら期限なし。
export interface TaskPreset {
  preset_id: string;
  title: string;
  /** 活動日の何日前/後か(-1 = 前日、0 = 当日)。null は期限なし。 */
  due_offset_days: number | null;
  /** 期限があるときの時刻 HH:MM(空欄は 12:00)。 */
  due_time: string;
  assignee_id: string;
  is_active: boolean;
}

export interface TaskPresetRequest {
  title: string;
  due_offset_days: number | null;
  due_time: string;
  assignee_id: string;
}

export interface ShoppingPresetRequest {
  label: string;
  unit_price_jpy: number;
  default_quantity: number;
}

export interface Attendance {
  activity_id: string;
  discord_user_id: string;
  status: AttendanceStatus;
  updated_at: string;
}

// routers/attendance_schemas.py の AttendanceUpdateRequest に対応
export interface AttendanceUpdateRequest {
  status: AttendanceStatus;
}

export interface AssignmentLogEntry {
  timestamp: string;
  activity_id: string;
  item_id: string | null;
  custom_name: string | null;
  assignee_id: string | null;
  action: AssignmentAction;
  actor_id: string;
  quantity: number;
}

// sheets/assignments_state.py の AssignmentSlot(畳み込み後の現在の割り当て)に対応
export interface AssignmentSlot {
  activity_id: string;
  item_id: string | null;
  custom_name: string | null;
  assignee_id: string | null;
  last_action_at: string;
  last_actor_id: string;
  quantity: number;
}

// routers/assignments_schemas.py の ItemCandidateOut に対応
export interface ItemCandidate {
  item: Item;
  requires_assignee: boolean;
  default_assignee_id: string | null;
}

// routers/assignments_schemas.py の AssignmentAddRequest に対応
export interface AssignmentAddRequest {
  activity_id: string;
  item_id?: string;
  custom_name?: string;
  assignee_id?: string;
  quantity?: number;
}

// routers/assignments_schemas.py の AssignmentRemoveRequest に対応
export interface AssignmentRemoveRequest {
  activity_id: string;
  item_id?: string;
  custom_name?: string;
}

// routers/tasks_schemas.py の TaskAssigneeInput に対応。member_id(登録済みユーザー)か
// label(部門名などの自由記述)のどちらか一方のみを持つ。
export interface TaskAssignee {
  member_id: string | null;
  label: string | null;
}

// sheets/schemas/tasks.py の Task + routers/tasks_schemas.py の TaskOut に対応。
// visibility は既存の Role をそのまま使う(admin/officer/member の階層チェックで
// 閲覧・作成・担当者指定・ステータス変更・編集・削除のすべてを判定する)。
export interface Task {
  task_id: string;
  title: string;
  description: string;
  /** null は期限なし(関連する活動日の詳細にだけ表示するタスク)。 */
  due_at: string | null;
  status: TaskStatus;
  visibility: Role;
  related_activity_id: string | null;
  reminder_offsets: string;
  google_event_id: string | null;
  is_active: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
  assignees: TaskAssignee[];
}

// routers/tasks_schemas.py の TaskCreateRequest に対応
export interface TaskCreateRequest {
  title: string;
  description: string;
  due_at: string | null;
  visibility: Role;
  related_activity_id: string | null;
  reminder_offsets: string;
  assignees: TaskAssignee[];
}

// routers/tasks_schemas.py の TaskUpdateRequest に対応。送ったフィールドだけが更新される。
export interface TaskUpdateRequest {
  title?: string;
  description?: string;
  due_at?: string | null;
  status?: TaskStatus;
  visibility?: Role;
  related_activity_id?: string | null;
  reminder_offsets?: string;
  assignees?: TaskAssignee[];
}

export interface InvalidRowOut {
  row_number: number;
  raw: Record<string, string>;
  reason: string;
}

export interface ListResponse<T> {
  data: T[];
  invalid_rows: InvalidRowOut[];
}

// auth/schemas.py の CurrentUserResponse に対応
export interface CurrentUser {
  discord_user_id: string;
  name: string;
  role: Role;
  is_active: boolean;
  locale: string;
  grade: string;
  name_kana: string;
}

// auth/schemas.py の UpdateProfileRequest に対応
export interface UpdateProfileRequest {
  name: string;
  name_kana: string;
  grade: string;
}

export interface ErrorBody {
  code: string;
  detail: string | null;
}

export interface AttendanceCheck {
  activity_id: string;
  discord_user_id: string;
  present: boolean;
  checked_by: string;
  checked_at: string;
}

export interface AttendanceCheckResponse {
  data: AttendanceCheck[];
}

export interface AttendanceCheckEntry {
  discord_user_id: string;
  present: boolean;
}

/** 活動の確定で Discord へ投稿する本文。names はメンション中の ID -> 表示名。 */
export interface ConfirmPreview {
  content: string;
  names: Record<string, string>;
  limit: number;
}
