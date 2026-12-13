"""Postgres の表を、既存ルータが期待する「シート互換のレコード」に見せるアダプタ。

保存先を差し替えても API の形(ルータ・フロント)を変えないための薄い層。
形の違う表だけをここで吸収し、それ以外は DbRepository をそのまま使う。
- users        : サークル所有などの is_system 行は一覧・検索に出さない
- activities   : 対象者(target 1セル)⇔ 対象者フラグ+記述
- assignments  : 追記ログ ⇔ 現在の割り当て(activity_items)。履歴は audit_log へ
- budget_items : 予算(budget_lines)と買い物(shopping_lines)を1つの一覧に見せる
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime

from psycopg.types.json import Jsonb

from errors import AppError

from .audit import write_audit
from .connection import Database
from .repository import DbRepository

PARTICIPANTS_LABEL = "イベント参加者"


def split_target(target: str) -> tuple[bool, str]:
    """target(自由記述1セル)を (イベント参加者を対象にするか, 記述) に分ける。"""
    if PARTICIPANTS_LABEL not in target:
        return False, target.strip()
    rest = target.replace(PARTICIPANTS_LABEL, "")
    return True, rest.strip(" 、,・/\n")


def join_target(participants: bool, note: str) -> str:
    if not participants:
        return note
    return f"{PARTICIPANTS_LABEL}、{note}" if note else PARTICIPANTS_LABEL


class UsersDbRepository(DbRepository):
    def __init__(self, db: Database) -> None:
        super().__init__(db, "users")

    def read_where(self, equals: Mapping[str, str]) -> list[dict[str, str]]:
        rows = super().read_where(equals)
        return [{k: v for k, v in row.items() if k != "is_system"} for row in rows if row.get("is_system") != "TRUE"]


class ActivitiesDbRepository(DbRepository):
    def __init__(self, db: Database) -> None:
        super().__init__(db, "activities")

    def _record_in(self, record: Mapping[str, str]) -> Mapping[str, str]:
        if "target" not in record:
            return record
        out = {k: v for k, v in record.items() if k != "target"}
        participants, note = split_target(record["target"])
        out["target_participants"] = "TRUE" if participants else "FALSE"
        out["target_note"] = note
        return out

    def _record_out(self, record: dict[str, str]) -> dict[str, str]:
        participants = record.pop("target_participants", "FALSE") == "TRUE"
        record["target"] = join_target(participants, record.pop("target_note", ""))
        return record


_ASSIGNMENT_SLOT = {
    "item_id": "item_id = %s",
    "custom_name": "custom_name = %s",
}


class AssignmentsDbRepository:
    """assignments の追記ログ互換。DB は現在の状態(activity_items)だけを持つので、
    - read_all : 現在の割り当てを「add のログ行」として返す(畳み込みの結果が同じになる)
    - append   : add は UPSERT(同じ枠は上書き)、remove は削除。どちらも audit_log に残す
    DB の行ロックと一意制約が競合を防ぐため、読んでから書く処理は要らない。"""

    def __init__(self, db: Database) -> None:
        self._db = db

    def read_all(self) -> list[dict[str, str]]:
        with self._db.connection() as conn:
            rows = conn.execute(
                "SELECT updated_at, activity_id, item_id, custom_name, assignee_id, updated_by, quantity "
                "FROM activity_items ORDER BY id"
            ).fetchall()
        return [
            {
                "timestamp": ts.isoformat(),
                "activity_id": activity_id,
                "item_id": item_id or "",
                "custom_name": custom_name or "",
                "assignee_id": assignee_id or "",
                "action": "add",
                "actor_id": updated_by or "system",
                "quantity": str(quantity),
            }
            for ts, activity_id, item_id, custom_name, assignee_id, updated_by, quantity in rows
        ]

    def append(self, record: Mapping[str, str]) -> None:
        item_id = record.get("item_id") or None
        custom_name = record.get("custom_name") or None
        if (item_id is None) == (custom_name is None):
            raise ValueError("item_id と custom_name はどちらか一方のみ指定する")
        slot_col, slot_val = ("item_id", item_id) if item_id else ("custom_name", custom_name)
        activity_id = record["activity_id"]
        actor = record.get("actor_id") or None
        at = datetime.fromisoformat(record["timestamp"])
        key = f"{activity_id}:{slot_val}"

        with self._db.connection() as conn:
            # 同じ枠の行を行ロックして、変更前の状態を audit_log に残す
            before = conn.execute(
                f"SELECT assignee_id, quantity FROM activity_items WHERE activity_id = %s AND {slot_col} = %s FOR UPDATE",
                (activity_id, slot_val),
            ).fetchone()
            before_json = Jsonb({"assignee_id": before[0], "quantity": before[1]}) if before else None

            if record.get("action") == "remove":
                conn.execute(
                    f"DELETE FROM activity_items WHERE activity_id = %s AND {slot_col} = %s",
                    (activity_id, slot_val),
                )
                after_json, operation = None, "delete"
            else:
                quantity = int(record.get("quantity") or 1)
                assignee = record.get("assignee_id") or None
                conn.execute(
                    f"INSERT INTO activity_items (activity_id, {slot_col}, assignee_id, quantity, updated_at, updated_by) "
                    f"VALUES (%s, %s, %s, %s, %s, %s) "
                    f"ON CONFLICT (activity_id, {slot_col}) WHERE {slot_col} IS NOT NULL DO UPDATE SET "
                    f"assignee_id = EXCLUDED.assignee_id, quantity = EXCLUDED.quantity, "
                    f"updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by",
                    (activity_id, slot_val, assignee, quantity, at, actor),
                )
                after_json = Jsonb({"assignee_id": assignee, "quantity": quantity})
                operation = "update" if before else "insert"

            if before is not None or operation != "delete":
                conn.execute(
                    "INSERT INTO audit_log (at, actor_id, table_name, row_key, operation, before, after) "
                    "VALUES (%s, %s, 'activity_items', %s, %s, %s, %s)",
                    (at, actor or "system", key, operation, before_json, after_json),
                )


class BudgetItemsDbRepository:
    """予算(budget_lines)と買い物(shopping_lines)を、従来どおり1つの budget_items 一覧に見せる。

    買い物の行 = 単価がある / すでに買った / 担当者がいる / 個数が2以上 のいずれか。
    それ以外(ラベルと金額だけ)は予算の行。"""

    _SHOPPING_FIELDS = (
        "budget_item_id", "activity_id", "label", "quantity", "unit_price_jpy",
        "amount_jpy", "purchased", "assignee_id", "is_active",
    )
    _BUDGET_FIELDS = ("budget_item_id", "activity_id", "label", "amount_jpy", "is_active")

    def __init__(self, db: Database) -> None:
        self._db = db
        self._budget = DbRepository(db, "budget_lines")
        self._shopping = DbRepository(db, "shopping_lines")

    def read_all(self) -> list[dict[str, str]]:
        rows = [
            {**r, "quantity": "1", "unit_price_jpy": "", "purchased": "FALSE", "assignee_id": ""}
            for r in self._budget.read_all()
        ]
        rows += self._shopping.read_all()
        return rows

    @staticmethod
    def _is_shopping(record: Mapping[str, str]) -> bool:
        return bool(
            (record.get("unit_price_jpy") or "").strip()
            or record.get("purchased") == "TRUE"
            or (record.get("assignee_id") or "").strip()
            or int(record.get("quantity") or 1) > 1
        )

    def append(self, record: Mapping[str, str]) -> None:
        if self._is_shopping(record):
            self._shopping.append({k: record[k] for k in self._SHOPPING_FIELDS if k in record})
        else:
            self._budget.append({k: record[k] for k in self._BUDGET_FIELDS if k in record})

    def update_by_key(self, key_column: str, key_value: str, record: Mapping[str, str]) -> None:
        if self._shopping.read_where({key_column: key_value}):
            self._shopping.update_by_key(key_column, key_value, record)
            return
        extra = set(record) - set(self._BUDGET_FIELDS)
        if not extra:
            self._budget.update_by_key(key_column, key_value, dict(record))
            return
        # 予算の行に「買った」「担当」「個数」を付けた → 買い物の行へ移す(1トランザクション)
        with self._db.connection() as conn:
            cur = conn.execute(
                "DELETE FROM budget_lines WHERE budget_item_id = %s "
                "RETURNING budget_item_id, activity_id, label, amount_jpy, is_active",
                (key_value,),
            )
            row = cur.fetchone()
            if row is None:
                raise AppError(404, "not_found", "budget item not found")
            current = {
                "budget_item_id": row[0], "activity_id": row[1], "label": row[2],
                "amount_jpy": str(row[3]), "is_active": "TRUE" if row[4] else "FALSE",
            }
            write_audit(
                conn, "budget_lines", key_value, "delete",
                {"budget_item_id": row[0], "activity_id": row[1], "label": row[2], "amount_jpy": row[3], "is_active": row[4]},
                None,
            )
            merged = {**current, **record}
            self._shopping._insert(
                conn, self._shopping._convert({k: v for k, v in merged.items() if k in self._SHOPPING_FIELDS})
            )


__all__: Sequence[str] = [
    "ActivitiesDbRepository",
    "AssignmentsDbRepository",
    "BudgetItemsDbRepository",
    "UsersDbRepository",
    "join_target",
    "split_target",
]
