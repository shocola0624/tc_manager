import { CIRCLE_OWNER_ID } from "../api/types";
import type { CurrentUser, Item } from "../api/types";

/**
 * routers/items_permissions.py の can_edit_item と同じ規則(CLAUDE.md §6 権限)。
 * サーバー側が最終的な認可を行うが、UI 側でも同じ規則でボタンの出し分けをする。
 */
export function canEditItem(item: Item, user: CurrentUser): boolean {
  if (item.owner_id === user.discord_user_id) {
    return true;
  }
  if (item.owner_id === CIRCLE_OWNER_ID) {
    return true; // サークルの持ち物は全員が編集・削除できる(2026-12-24)
  }
  return user.role === "admin";
}
