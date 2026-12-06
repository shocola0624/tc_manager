import type { Task } from "../api/types";

/** 期限のあるタスク。期限なしのタスク(鍵を借りる等)は活動詳細にだけ出し、
 * ホーム・タスク一覧・カレンダー・バッジ・リマインドには出さない。 */
export type DatedTask = Task & { due_at: string };

export function hasDeadline(task: Task): task is DatedTask {
  return task.due_at !== null;
}

/** 期限切れかどうか。完了済み・期限なしのタスクは対象外にする
 * (すでに終わっているものや、期限のないものを警告表示する意味がないため)。 */
export function isTaskOverdue(task: Pick<Task, "due_at" | "status">, now: Date = new Date()): boolean {
  if (task.status === "done" || task.due_at === null) return false;
  return new Date(task.due_at).getTime() < now.getTime();
}
