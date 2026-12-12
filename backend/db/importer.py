"""Sheets の全データを Postgres へ取り込む(docs/db-redesign.md §8)。

方針:
- 取り込みは1トランザクション。commit=False(既定)なら最後にロールバックし、レポートだけ返す(予行演習)。
- 不正な行(型・必須・コード値)や参照切れは、直さずに**スキップしてレポートへ出す**。
- assignments の追記ログは畳み込んで activity_items にし、元のログは audit_log へ
  legacy_import として1行ずつ残す(原本を失わない)。
- activities.target(1セル)は 対象者フラグ+記述 に分け、activities.tasks(自由記述)は
  1行ずつ tasks の行へ変える。
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime

import psycopg
from psycopg.types.json import Jsonb

from sheets.assignments_state import fold_assignment_log
from sheets.parsing import parse_records
from sheets.schemas import (
    Activity,
    AssignmentLogEntry,
    Attendance,
    BudgetItem,
    Item,
    ShoppingPreset,
    Task,
    TaskAssignee,
    TaskPreset,
    User,
)
from ulid import generate_ulid

PARTICIPANTS_LABEL = "イベント参加者"


@dataclass
class Report:
    imported: dict[str, int] = field(default_factory=dict)
    skipped: list[str] = field(default_factory=list)

    def count(self, table: str, n: int = 1) -> None:
        self.imported[table] = self.imported.get(table, 0) + n

    def skip(self, sheet: str, key: str, reason: str) -> None:
        self.skipped.append(f"{sheet} [{key}]: {reason}")

    def render(self) -> str:
        lines = ["取り込み件数:"] + [f"  {t}: {n}" for t, n in sorted(self.imported.items())]
        lines.append(f"スキップ: {len(self.skipped)} 件")
        lines += [f"  - {s}" for s in self.skipped]
        return "\n".join(lines)


def split_target(target: str) -> tuple[bool, str]:
    """旧 target(自由記述1セル)を (イベント参加者を対象にするか, 記述) に分ける。"""
    if PARTICIPANTS_LABEL not in target:
        return False, target.strip()
    rest = target.replace(PARTICIPANTS_LABEL, "")
    return True, rest.strip(" 、,・/\n")


def _insert(conn: psycopg.Connection, table: str, values: Mapping[str, object]) -> None:
    cols = list(values)
    conn.execute(
        f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join(['%s'] * len(cols))})",
        [values[c] for c in cols],
    )


def _valid(report: Report, sheet: str, records, model, key):
    result = parse_records(records, model)
    for bad in result.invalid:
        report.skip(sheet, f"行{bad.row_number}", " ".join(bad.reason.split())[:200])
    return result.valid


def import_sheets(
    conn: psycopg.Connection,
    sheets: Mapping[str, Sequence[Mapping[str, str]]],
    *,
    commit: bool = False,
) -> Report:
    """sheets: シート名 → read_all() の結果。存在しないシートは空として扱う。"""
    report = Report()
    now = datetime.now(UTC)
    get = lambda name: sheets.get(name, [])

    with conn.transaction(force_rollback=not commit):
        # users(CIRCLE は 0001 で作成済み)
        user_ids = {"CIRCLE"}
        for u in _valid(report, "users", get("users"), User, "discord_user_id"):
            if u.discord_user_id == "CIRCLE" or u.discord_user_id in user_ids:
                report.skip("users", u.discord_user_id, "重複または予約済みのID")
                continue
            _insert(conn, "users", {
                "discord_user_id": u.discord_user_id, "name": u.name, "role": u.role.value,
                "is_active": u.is_active, "locale": u.locale, "registered_at": u.registered_at,
                "grade": u.grade,
            })
            user_ids.add(u.discord_user_id)
            report.count("users")

        item_ids: set[str] = set()
        for i in _valid(report, "items", get("items"), Item, "item_id"):
            if i.owner_id not in user_ids:
                report.skip("items", i.item_id, f"所有者 {i.owner_id} が users にない")
                continue
            if i.item_id in item_ids:
                report.skip("items", i.item_id, "item_id の重複")
                continue
            _insert(conn, "items", {
                "item_id": i.item_id, "owner_id": i.owner_id, "name": i.name, "maker": i.maker,
                "category": i.category.value, "storage": i.storage.value, "note": i.note,
                "quantity": i.quantity, "is_active": i.is_active,
            })
            item_ids.add(i.item_id)
            report.count("items")

        activity_ids: set[str] = set()
        for a in _valid(report, "activities", get("activities"), Activity, "activity_id"):
            if a.owner_id not in user_ids:
                report.skip("activities", a.activity_id, f"責任者 {a.owner_id} が users にない")
                continue
            if a.activity_id in activity_ids or a.duration_min <= 0:
                report.skip("activities", a.activity_id, "重複、または所要時間が0以下")
                continue
            participants, note = split_target(a.target)
            _insert(conn, "activities", {
                "activity_id": a.activity_id, "starts_at": a.starts_at, "duration_min": a.duration_min,
                "location": a.location, "title": a.title, "description": a.description,
                "target_participants": participants, "target_note": note, "owner_id": a.owner_id,
                "note": a.note, "announce_message_id": a.announce_message_id, "is_active": a.is_active,
            })
            activity_ids.add(a.activity_id)
            report.count("activities")
            # 旧 activities.tasks(自由記述)を tasks の行へ
            for line in (ln.strip() for ln in a.tasks.replace("、", "\n").splitlines()):
                if not line:
                    continue
                _insert(conn, "tasks", {
                    "task_id": generate_ulid(), "title": line[:200], "visibility": "member",
                    "related_activity_id": a.activity_id, "created_by": a.owner_id,
                    "created_at": now, "updated_at": now,
                })
                report.count("tasks(旧 activities.tasks から)")

        for r in _valid(report, "attendance", get("attendance"), Attendance, "activity_id"):
            if r.activity_id not in activity_ids or r.discord_user_id not in user_ids:
                report.skip("attendance", f"{r.activity_id}/{r.discord_user_id}", "活動またはユーザーがない")
                continue
            conn.execute(
                "INSERT INTO rsvps (activity_id, discord_user_id, status, updated_at) VALUES (%s,%s,%s,%s) "
                "ON CONFLICT (activity_id, discord_user_id) DO UPDATE "
                "SET status = EXCLUDED.status, updated_at = EXCLUDED.updated_at "
                "WHERE rsvps.updated_at <= EXCLUDED.updated_at",
                (r.activity_id, r.discord_user_id, r.status.value, r.updated_at),
            )
            report.count("rsvps")

        # assignments: 原本は audit_log へ、現在の状態は activity_items へ
        entries = _valid(report, "assignments", get("assignments"), AssignmentLogEntry, "timestamp")
        for e in sorted(entries, key=lambda e: e.timestamp):
            _insert(conn, "audit_log", {
                "at": e.timestamp, "actor_id": e.actor_id, "table_name": "activity_items",
                "row_key": f"{e.activity_id}:{e.slot_key}", "operation": "legacy_import",
                "after": Jsonb(e.model_dump(mode="json")),
            })
            report.count("audit_log(旧 assignments)")
        for s in fold_assignment_log(entries):
            key = s.item_id or s.custom_name or ""
            if s.activity_id not in activity_ids or (s.item_id and s.item_id not in item_ids):
                report.skip("assignments", f"{s.activity_id}/{key}", "活動または器具がない")
                continue
            assignee = s.assignee_id if s.assignee_id in user_ids else None
            if s.assignee_id and assignee is None:
                report.skip("assignments", f"{s.activity_id}/{key}", f"担当者 {s.assignee_id} がいないため未定で取り込み")
            _insert(conn, "activity_items", {
                "activity_id": s.activity_id, "item_id": s.item_id, "custom_name": s.custom_name,
                "assignee_id": assignee, "quantity": s.quantity, "updated_at": s.last_action_at,
                "updated_by": s.last_actor_id if s.last_actor_id in user_ids else None,
            })
            report.count("activity_items")

        # budget_items: 単価のある行は買い物、ない行は予算
        for b in _valid(report, "budget_items", get("budget_items"), BudgetItem, "budget_item_id"):
            if b.activity_id not in activity_ids:
                report.skip("budget_items", b.budget_item_id, "活動がない")
                continue
            assignee = b.assignee_id if b.assignee_id in user_ids else None
            if b.unit_price_jpy is not None:
                _insert(conn, "shopping_lines", {
                    "budget_item_id": b.budget_item_id, "activity_id": b.activity_id, "label": b.label,
                    "quantity": b.quantity, "unit_price_jpy": b.unit_price_jpy, "purchased": b.purchased,
                    "assignee_id": assignee, "is_active": b.is_active,
                })
                report.count("shopping_lines")
            else:
                if b.amount_jpy < 0:
                    report.skip("budget_items", b.budget_item_id, "金額が負")
                    continue
                _insert(conn, "budget_lines", {
                    "budget_item_id": b.budget_item_id, "activity_id": b.activity_id, "label": b.label,
                    "amount_jpy": b.amount_jpy, "is_active": b.is_active,
                })
                report.count("budget_lines")

        task_ids: set[str] = set()
        for t in _valid(report, "tasks", get("tasks"), Task, "task_id"):
            if t.created_by not in user_ids or (t.related_activity_id and t.related_activity_id not in activity_ids):
                report.skip("tasks", t.task_id, "作成者または関連活動がない")
                continue
            _insert(conn, "tasks", {
                "task_id": t.task_id, "title": t.title, "description": t.description, "due_at": t.due_at,
                "status": t.status.value, "visibility": t.visibility.value,
                "related_activity_id": t.related_activity_id, "reminder_offsets": t.reminder_offsets,
                "google_event_id": t.google_event_id, "is_active": t.is_active,
                "created_by": t.created_by, "created_at": t.created_at, "updated_at": t.updated_at,
            })
            task_ids.add(t.task_id)
            report.count("tasks")

        seen: set[tuple[str, str]] = set()
        for ta in _valid(report, "task_assignees", get("task_assignees"), TaskAssignee, "task_id"):
            key = (ta.task_id, ta.member_id or f"label:{ta.label}")
            if ta.task_id not in task_ids or (ta.member_id and ta.member_id not in user_ids) or key in seen:
                report.skip("task_assignees", f"{ta.task_id}/{key[1]}", "タスク・担当者がない、または重複")
                continue
            seen.add(key)
            _insert(conn, "task_assignees", {"task_id": ta.task_id, "member_id": ta.member_id, "label": ta.label})
            report.count("task_assignees")

        for p in _valid(report, "task_presets", get("task_presets"), TaskPreset, "preset_id"):
            _insert(conn, "task_presets", {
                "preset_id": p.preset_id, "title": p.title, "due_offset_days": p.due_offset_days,
                "due_time": p.due_time, "assignee_id": p.assignee_id, "is_active": p.is_active,
            })
            report.count("task_presets")
        for p in _valid(report, "shopping_presets", get("shopping_presets"), ShoppingPreset, "preset_id"):
            _insert(conn, "shopping_presets", {
                "preset_id": p.preset_id, "label": p.label, "unit_price_jpy": p.unit_price_jpy,
                "default_quantity": p.default_quantity, "is_active": p.is_active,
            })
            report.count("shopping_presets")

        for i, row in enumerate(get("reminder_log"), start=2):
            try:
                if row["task_id"] not in task_ids:
                    raise ValueError("タスクがない")
                conn.execute(
                    "INSERT INTO reminder_log (task_id, offset_key, channel, member_id, sent_at) "
                    "VALUES (%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING",
                    (row["task_id"], row["offset_key"], row["channel"], row["member_id"],
                     datetime.fromisoformat(row["sent_at"])),
                )
                report.count("reminder_log")
            except (KeyError, ValueError) as exc:
                report.skip("reminder_log", f"行{i}", str(exc))
    return report
