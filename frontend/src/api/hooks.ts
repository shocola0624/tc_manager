import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import type { ApiError } from "./client";
import {
  activitiesApi,
  assignmentsApi,
  attendanceApi,
  attendanceChecksApi,
  budgetItemsApi,
  shoppingPresetsApi,
  taskPresetsApi,
  itemsApi,
  tasksApi,
  usersApi,
} from "./endpoints";
import type {
  AttendanceCheckEntry,
  AttendanceCheckResponse,
  User,
  Activity,
  ConfirmPreview,
  ActivityCreateRequest,
  ActivityUpdateRequest,
  AssignmentAddRequest,
  AssignmentLogEntry,
  AssignmentRemoveRequest,
  Attendance,
  AttendanceStatus,
  BudgetItem,
  BudgetItemCreateRequest,
  BudgetItemUpdateRequest,
  ShoppingPreset,
  ShoppingPresetRequest,
  TaskPreset,
  TaskPresetRequest,
  Item,
  ItemBulkCreateRequest,
  ItemCreateRequest,
  ItemUpdateRequest,
  Task,
  TaskCreateRequest,
  TaskUpdateRequest,
} from "./types";

// queryClient の defaultOptions(staleTime: Infinity など)に乗るので、
// 個々のフックで再取得系オプションを繰り返す必要はない。

export function useUsers() {
  return useQuery({ queryKey: ["users"], queryFn: usersApi.list });
}

export function useItems() {
  return useQuery({ queryKey: ["items"], queryFn: itemsApi.list });
}

export function useActivities() {
  return useQuery({ queryKey: ["activities"], queryFn: activitiesApi.list });
}

// ホーム画面向けの軽量版(CLAUDE.md §9)。["activities"] を接頭辞に持つため、
// 通常の useActivities() 用の invalidateQueries(["activities"]) でまとめて再検証される
// (useAssignmentCandidates 等と同じ命名規約)。
export function useCurrentWindowActivities() {
  return useQuery({ queryKey: ["activities", "current-window"], queryFn: activitiesApi.currentWindow });
}

export function useAttendance() {
  return useQuery({ queryKey: ["attendance"], queryFn: attendanceApi.list });
}

// useCurrentWindowActivities() と同じ位置づけ(CLAUDE.md §9)。
export function useCurrentWindowAttendance() {
  return useQuery({ queryKey: ["attendance", "current-window"], queryFn: attendanceApi.currentWindow });
}

export function useAssignmentLog() {
  return useQuery({ queryKey: ["assignments"], queryFn: assignmentsApi.list });
}

// 追記専用ログを畳み込んだ現在の割り当て状態(CLAUDE.md §4)。activity_id でのフィルターは
// useAttendance() 同様、呼び出し側でキャッシュ済みデータに対して行う。
export function useCurrentAssignments() {
  return useQuery({ queryKey: ["assignments", "current"], queryFn: assignmentsApi.current });
}

// 候補一覧(CLAUDE.md §5)は出欠状況に依存するため activity_id ごと・拡張モードの
// on/off ごとにキャッシュする。カテゴリー/所有者フィルターは呼び出し側でこの結果に対して行う。
export function useAssignmentCandidates(activityId: string, extended: boolean) {
  return useQuery({
    queryKey: ["assignments", "candidates", activityId, extended],
    queryFn: () => assignmentsApi.candidates(activityId, extended),
  });
}

// 書き込み成功時は該当 queryKey だけを invalidate する規約(CLAUDE.md §3)。

export function useCreateItem() {
  const queryClient = useQueryClient();
  return useMutation<Item, ApiError, ItemCreateRequest>({
    mutationFn: (payload) => itemsApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["items"] });
    },
  });
}

export function useCreateItemsBulk() {
  const queryClient = useQueryClient();
  return useMutation<Item[], ApiError, ItemBulkCreateRequest>({
    mutationFn: (payload) => itemsApi.createBulk(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["items"] });
    },
  });
}

export function useUpdateItem() {
  const queryClient = useQueryClient();
  return useMutation<Item, ApiError, { itemId: string; payload: ItemUpdateRequest }>({
    mutationFn: ({ itemId, payload }) => itemsApi.update(itemId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["items"] });
    },
  });
}

export function useDeleteItem() {
  const queryClient = useQueryClient();
  return useMutation<Item, ApiError, string>({
    mutationFn: (itemId) => itemsApi.remove(itemId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["items"] });
    },
  });
}

export function useCreateActivity() {
  const queryClient = useQueryClient();
  return useMutation<Activity, ApiError, ActivityCreateRequest>({
    mutationFn: (payload) => activitiesApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}

export function useUpdateActivity() {
  const queryClient = useQueryClient();
  return useMutation<Activity, ApiError, { activityId: string; payload: ActivityUpdateRequest }>({
    mutationFn: ({ activityId, payload }) => activitiesApi.update(activityId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}

export function useDeleteActivity() {
  const queryClient = useQueryClient();
  return useMutation<Activity, ApiError, string>({
    mutationFn: (activityId) => activitiesApi.remove(activityId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}

export function useAnnounceActivity() {
  const queryClient = useQueryClient();
  return useMutation<Activity, ApiError, string>({
    mutationFn: (activityId) => activitiesApi.announce(activityId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}

/** 投稿前の確認用。古い内容を見せないよう、開くたびに取り直して残さない。 */
export function useConfirmPreview(activityId: string) {
  return useQuery<ConfirmPreview, ApiError>({
    queryKey: ["confirm-preview", activityId],
    queryFn: () => activitiesApi.confirmPreview(activityId),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
  });
}

export function useConfirmActivity() {
  const queryClient = useQueryClient();
  return useMutation<Activity, ApiError, { activityId: string; content: string }>({
    mutationFn: ({ activityId, content }) => activitiesApi.confirm(activityId, content),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}

export function useSetAttendance() {
  const queryClient = useQueryClient();
  return useMutation<Attendance, ApiError, { activityId: string; status: AttendanceStatus }>({
    mutationFn: ({ activityId, status }) => attendanceApi.setMine(activityId, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
    },
  });
}

// ["assignments"] を invalidate すると ["assignments", "current"] / ["assignments", "candidates", ...]
// もプレフィックス一致でまとめて再検証される。

export function useAddAssignment() {
  const queryClient = useQueryClient();
  return useMutation<AssignmentLogEntry, ApiError, AssignmentAddRequest>({
    mutationFn: (payload) => assignmentsApi.add(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["assignments"] });
    },
  });
}

export function useRemoveAssignment() {
  const queryClient = useQueryClient();
  return useMutation<AssignmentLogEntry, ApiError, AssignmentRemoveRequest>({
    mutationFn: (payload) => assignmentsApi.remove(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["assignments"] });
    },
  });
}

export function useBudgetItems() {
  return useQuery({ queryKey: ["budgetItems"], queryFn: budgetItemsApi.list });
}

export function useCreateBudgetItem() {
  const queryClient = useQueryClient();
  return useMutation<BudgetItem, ApiError, BudgetItemCreateRequest>({
    mutationFn: (payload) => budgetItemsApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["budgetItems"] });
    },
  });
}

export function useUpdateBudgetItem() {
  const queryClient = useQueryClient();
  return useMutation<BudgetItem, ApiError, { budgetItemId: string; payload: BudgetItemUpdateRequest }>({
    mutationFn: ({ budgetItemId, payload }) => budgetItemsApi.update(budgetItemId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["budgetItems"] });
    },
  });
}

export function useShoppingPresets() {
  return useQuery({ queryKey: ["shoppingPresets"], queryFn: shoppingPresetsApi.list });
}

export function useSaveShoppingPreset() {
  const queryClient = useQueryClient();
  return useMutation<ShoppingPreset, ApiError, { presetId?: string; payload: ShoppingPresetRequest }>({
    mutationFn: ({ presetId, payload }) =>
      presetId ? shoppingPresetsApi.update(presetId, payload) : shoppingPresetsApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["shoppingPresets"] });
    },
  });
}

export function useDeleteShoppingPreset() {
  const queryClient = useQueryClient();
  return useMutation<ShoppingPreset, ApiError, string>({
    mutationFn: (presetId) => shoppingPresetsApi.remove(presetId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["shoppingPresets"] });
    },
  });
}

export function useDeleteBudgetItem() {
  const queryClient = useQueryClient();
  return useMutation<BudgetItem, ApiError, string>({
    mutationFn: (budgetItemId) => budgetItemsApi.remove(budgetItemId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["budgetItems"] });
    },
  });
}

export function useTasks() {
  return useQuery({ queryKey: ["tasks"], queryFn: tasksApi.list });
}

export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation<Task, ApiError, TaskCreateRequest>({
    mutationFn: (payload) => tasksApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  return useMutation<Task, ApiError, { taskId: string; payload: TaskUpdateRequest }>({
    mutationFn: ({ taskId, payload }) => tasksApi.update(taskId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

export function useDeleteTask() {
  const queryClient = useQueryClient();
  return useMutation<Task, ApiError, string>({
    mutationFn: (taskId) => tasksApi.remove(taskId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

export function useTaskPresets() {
  return useQuery({ queryKey: ["taskPresets"], queryFn: taskPresetsApi.list });
}

export function useSaveTaskPreset() {
  const queryClient = useQueryClient();
  return useMutation<TaskPreset, ApiError, { presetId?: string; payload: TaskPresetRequest }>({
    mutationFn: ({ presetId, payload }) =>
      presetId ? taskPresetsApi.update(presetId, payload) : taskPresetsApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["taskPresets"] });
    },
  });
}

export function useDeleteTaskPreset() {
  const queryClient = useQueryClient();
  return useMutation<TaskPreset, ApiError, string>({
    mutationFn: (presetId) => taskPresetsApi.remove(presetId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["taskPresets"] });
    },
  });
}

export function useSetUserActive() {
  const queryClient = useQueryClient();
  return useMutation<User, ApiError, { discordUserId: string; isActive: boolean }>({
    mutationFn: ({ discordUserId, isActive }) => usersApi.setActive(discordUserId, isActive),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useAttendanceCheck(activityId: string | undefined) {
  return useQuery({
    queryKey: ["attendance-check", activityId],
    queryFn: () => attendanceChecksApi.get(activityId ?? ""),
    enabled: Boolean(activityId),
  });
}

export function useSaveAttendanceCheck() {
  const queryClient = useQueryClient();
  return useMutation<AttendanceCheckResponse, ApiError, { activityId: string; entries: AttendanceCheckEntry[] }>({
    mutationFn: ({ activityId, entries }) => attendanceChecksApi.save(activityId, entries),
    onSuccess: (_data, { activityId }) => {
      void queryClient.invalidateQueries({ queryKey: ["attendance-check", activityId] });
    },
  });
}
