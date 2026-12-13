"""変更の履歴(audit_log)に使う、操作した人の受け渡し。

ルータは「誰が」を知っているが、保存を行うリポジトリは知らない。リクエストごとに
操作した人の discord_user_id をここへ入れておくと、リポジトリが同じトランザクションの中で
audit_log に残す。入れていない処理(定期実行など)は "system" として残る。
"""

from __future__ import annotations

import json
from contextvars import ContextVar
from typing import Any

from psycopg.types.json import Jsonb

SYSTEM_ACTOR = "system"

_actor: ContextVar[str] = ContextVar("audit_actor", default=SYSTEM_ACTOR)

# 履歴を取らない表: 履歴そのもの・送信済みの記録・同期の実行記録・マイグレーションの記録
EXCLUDED_TABLES = frozenset({"audit_log", "reminder_log", "sync_runs", "schema_migrations"})


def set_actor(actor_id: str) -> None:
    _actor.set(actor_id or SYSTEM_ACTOR)


def current_actor() -> str:
    return _actor.get()


def to_jsonb(row: dict[str, Any] | None) -> Jsonb | None:
    if row is None:
        return None
    return Jsonb(row, dumps=lambda obj: json.dumps(obj, ensure_ascii=False, default=str))


def write_audit(
    conn,
    table: str,
    row_key: str,
    operation: str,
    before: dict[str, Any] | None,
    after: dict[str, Any] | None,
) -> None:
    conn.execute(
        "INSERT INTO audit_log (actor_id, table_name, row_key, operation, before, after) "
        "VALUES (%s, %s, %s, %s, %s, %s)",
        (current_actor(), table, row_key, operation, to_jsonb(before), to_jsonb(after)),
    )
