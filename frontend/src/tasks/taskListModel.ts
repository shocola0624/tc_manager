import type { Role, Task } from "../api/types";
import { roleRank } from "./permissions";

/** 担当者に自分が入っているタスクと、それ以外に分ける。並び順は変えない。
 * 部門名などの自由記述の担当は、誰が含まれるか分からないので「それ以外」に入る。 */
export function splitByAssignee<T extends Pick<Task, "assignees">>(tasks: T[], userId: string): { mine: T[]; others: T[] } {
  const isMine = (task: T) => task.assignees.some((assignee) => assignee.member_id === userId);
  return { mine: tasks.filter(isMine), others: tasks.filter((task) => !isMine(task)) };
}

/** 色の凡例に出す公開範囲。部員向けは既定なので出さず、自分が見られない範囲も出さない。 */
export function legendRoles(userRole: Role): Role[] {
  return (["officer", "admin"] as const).filter((role) => roleRank(role) <= roleRank(userRole));
}
