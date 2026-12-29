import { API_BASE, apiClient } from "./client";
import type {
  Activity,
  ConfirmPreview,
  ActivityCreateRequest,
  ActivityUpdateRequest,
  Attendance,
  AttendanceCheckEntry,
  AttendanceCheckResponse,
  AttendanceStatus,
  AttendanceUpdateRequest,
  AssignmentAddRequest,
  AssignmentLogEntry,
  AssignmentRemoveRequest,
  AssignmentSlot,
  BudgetItem,
  BudgetItemCreateRequest,
  BudgetItemUpdateRequest,
  ShoppingPreset,
  ShoppingPresetRequest,
  TaskPreset,
  TaskPresetRequest,
  CurrentUser,
  Item,
  ItemCandidate,
  ItemBulkCreateRequest,
  ItemCreateRequest,
  ItemUpdateRequest,
  ListResponse,
  Task,
  TaskCreateRequest,
  TaskUpdateRequest,
  UpdateProfileRequest,
  User,
} from "./types";

export const authApi = {
  me: () => apiClient.get<CurrentUser>("/auth/me"),
  register: (payload: { name: string; name_kana: string }) =>
    apiClient.post<CurrentUser>("/auth/register", payload),
  updateProfile: (payload: UpdateProfileRequest) =>
    apiClient.patch<CurrentUser>("/auth/me", payload),
  logout: () => apiClient.post<{ ok: boolean }>("/auth/logout"),
  // OAuth はリダイレクトを伴う実ナビゲーションであり fetch では扱わない。
  // <a href={authApi.loginUrl()}> のように使う。
  loginUrl: () => `${API_BASE}/auth/discord/login`,
};

export const usersApi = {
  list: () => apiClient.get<ListResponse<User>>("/api/users"),
  /** 退会(false)・復帰(true)。幹部だけ。 */
  setActive: (discordUserId: string, isActive: boolean) =>
    apiClient.patch<User>(`/api/users/${encodeURIComponent(discordUserId)}/active`, { is_active: isActive }),
};

export const attendanceChecksApi = {
  get: (activityId: string) =>
    apiClient.get<AttendanceCheckResponse>(`/api/attendance-checks/${encodeURIComponent(activityId)}`),
  save: (activityId: string, entries: AttendanceCheckEntry[]) =>
    apiClient.put<AttendanceCheckResponse>(`/api/attendance-checks/${encodeURIComponent(activityId)}`, { entries }),
};

export const itemsApi = {
  list: () => apiClient.get<ListResponse<Item>>("/api/items"),
  create: (payload: ItemCreateRequest) => apiClient.post<Item>("/api/items", payload),
  createBulk: (payload: ItemBulkCreateRequest) => apiClient.post<Item[]>("/api/items/bulk", payload),
  update: (itemId: string, payload: ItemUpdateRequest) =>
    apiClient.patch<Item>(`/api/items/${encodeURIComponent(itemId)}`, payload),
  remove: (itemId: string) => apiClient.delete<Item>(`/api/items/${encodeURIComponent(itemId)}`),
};

export const activitiesApi = {
  list: () => apiClient.get<ListResponse<Activity>>("/api/activities"),
  // ホーム画面など「直近の活動」だけが必要な画面向けの軽量版(CLAUDE.md §9)。
  // 過去の活動一覧など全件が必要な場合は list() を使うこと。
  currentWindow: () => apiClient.get<ListResponse<Activity>>("/api/activities/current-window"),
  create: (payload: ActivityCreateRequest) =>
    apiClient.post<Activity>("/api/activities", payload),
  update: (activityId: string, payload: ActivityUpdateRequest) =>
    apiClient.patch<Activity>(`/api/activities/${encodeURIComponent(activityId)}`, payload),
  remove: (activityId: string) =>
    apiClient.delete<Activity>(`/api/activities/${encodeURIComponent(activityId)}`),
  announce: (activityId: string) =>
    apiClient.post<Activity>(`/api/activities/${encodeURIComponent(activityId)}/announce`),
  confirmPreview: (activityId: string) =>
    apiClient.get<ConfirmPreview>(`/api/activities/${encodeURIComponent(activityId)}/confirm-preview`),
  confirm: (activityId: string, content: string) =>
    apiClient.post<Activity>(`/api/activities/${encodeURIComponent(activityId)}/confirm`, { content }),
};

export const attendanceApi = {
  list: () => apiClient.get<ListResponse<Attendance>>("/api/attendance"),
  // activitiesApi.currentWindow() と同じ位置づけ(CLAUDE.md §9)。
  currentWindow: () => apiClient.get<ListResponse<Attendance>>("/api/attendance/current-window"),
  setMine: (activityId: string, status: AttendanceStatus) =>
    apiClient.put<Attendance>(`/api/attendance/${encodeURIComponent(activityId)}`, {
      status,
    } satisfies AttendanceUpdateRequest),
};

export const assignmentsApi = {
  list: () => apiClient.get<ListResponse<AssignmentLogEntry>>("/api/assignments"),
  current: () => apiClient.get<AssignmentSlot[]>("/api/assignments/current"),
  candidates: (activityId: string, extended: boolean) =>
    apiClient.get<ItemCandidate[]>(
      `/api/assignments/candidates?${new URLSearchParams({
        activity_id: activityId,
        extended: String(extended),
      }).toString()}`,
    ),
  add: (payload: AssignmentAddRequest) =>
    apiClient.post<AssignmentLogEntry>("/api/assignments", payload),
  remove: (payload: AssignmentRemoveRequest) =>
    apiClient.post<AssignmentLogEntry>("/api/assignments/remove", payload),
};

export const budgetItemsApi = {
  list: () => apiClient.get<ListResponse<BudgetItem>>("/api/budget-items"),
  create: (payload: BudgetItemCreateRequest) =>
    apiClient.post<BudgetItem>("/api/budget-items", payload),
  update: (budgetItemId: string, payload: BudgetItemUpdateRequest) =>
    apiClient.patch<BudgetItem>(`/api/budget-items/${encodeURIComponent(budgetItemId)}`, payload),
  remove: (budgetItemId: string) =>
    apiClient.delete<BudgetItem>(`/api/budget-items/${encodeURIComponent(budgetItemId)}`),
};

export const shoppingPresetsApi = {
  list: () => apiClient.get<ListResponse<ShoppingPreset>>("/api/shopping-presets"),
  create: (payload: ShoppingPresetRequest) =>
    apiClient.post<ShoppingPreset>("/api/shopping-presets", payload),
  update: (presetId: string, payload: ShoppingPresetRequest) =>
    apiClient.put<ShoppingPreset>(`/api/shopping-presets/${encodeURIComponent(presetId)}`, payload),
  remove: (presetId: string) =>
    apiClient.delete<ShoppingPreset>(`/api/shopping-presets/${encodeURIComponent(presetId)}`),
};

export const tasksApi = {
  list: () => apiClient.get<ListResponse<Task>>("/api/tasks"),
  create: (payload: TaskCreateRequest) => apiClient.post<Task>("/api/tasks", payload),
  update: (taskId: string, payload: TaskUpdateRequest) =>
    apiClient.patch<Task>(`/api/tasks/${encodeURIComponent(taskId)}`, payload),
  remove: (taskId: string) => apiClient.delete<Task>(`/api/tasks/${encodeURIComponent(taskId)}`),
};

export const taskPresetsApi = {
  list: () => apiClient.get<ListResponse<TaskPreset>>("/api/task-presets"),
  create: (payload: TaskPresetRequest) => apiClient.post<TaskPreset>("/api/task-presets", payload),
  update: (presetId: string, payload: TaskPresetRequest) =>
    apiClient.put<TaskPreset>(`/api/task-presets/${encodeURIComponent(presetId)}`, payload),
  remove: (presetId: string) =>
    apiClient.delete<TaskPreset>(`/api/task-presets/${encodeURIComponent(presetId)}`),
};
