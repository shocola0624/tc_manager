from __future__ import annotations

import threading

import psycopg
import pytest

from db.migrate import migrate, migration_files
from db.repository import DbRepository
from sheets.exceptions import RowNotFoundError

NOW = "2026-12-09T10:00:00+09:00"


def _seed(database) -> None:
    DbRepository(database, "users").append_many(
        [
            {"discord_user_id": "u1", "name": "A", "role": "admin", "is_active": "TRUE"},
            {"discord_user_id": "u2", "name": "B", "role": "member", "is_active": "TRUE"},
        ]
    )
    DbRepository(database, "activities").append(
        {
            "activity_id": "a1",
            "starts_at": "2026-12-10T13:30:00+09:00",
            "duration_min": "150",
            "title": "抽出会",
            "owner_id": "u1",
        }
    )


def test_migration_is_idempotent(database) -> None:
    with psycopg.connect(database._url, autocommit=True) as conn:
        assert migrate(conn) == []
        count = conn.execute("SELECT count(*) FROM schema_migrations").fetchone()[0]
    assert count == len(migration_files())


def test_circle_row_is_a_system_user(database) -> None:
    rows = DbRepository(database, "users").read_where({"discord_user_id": "CIRCLE"})
    assert rows[0]["is_system"] == "TRUE"


def test_value_roundtrip_uses_sheet_style_strings(database) -> None:
    _seed(database)
    activity = DbRepository(database, "activities").read_all()[0]
    assert activity["duration_min"] == "150"
    assert activity["is_active"] == "TRUE"
    assert activity["announce_message_id"] == ""
    assert activity["starts_at"].startswith("2026-12-10T")


def test_blank_integer_uses_column_default(database) -> None:
    _seed(database)
    repo = DbRepository(database, "items")
    repo.append(
        {"item_id": "i1", "owner_id": "u1", "name": "ミル", "category": "grinder", "storage": "clubroom", "quantity": ""}
    )
    assert repo.read_all()[0]["quantity"] == "1"


@pytest.mark.parametrize(
    "table,record",
    [
        ("items", {"item_id": "i", "owner_id": "u1", "name": "x", "category": "bogus", "storage": "owner"}),
        ("items", {"item_id": "i", "owner_id": "nobody", "name": "x", "category": "other", "storage": "owner"}),
        ("items", {"item_id": "i", "owner_id": "u1", "name": "x", "category": "other", "storage": "owner", "quantity": "0"}),
        ("activities", {"activity_id": "b", "starts_at": NOW, "duration_min": "0", "title": "t", "owner_id": "u1"}),
        ("rsvps", {"activity_id": "a1", "discord_user_id": "u1", "status": "maybe", "updated_at": NOW}),
        ("rsvps", {"activity_id": "none", "discord_user_id": "u1", "status": "absent", "updated_at": NOW}),
        ("budget_lines", {"budget_item_id": "b", "activity_id": "a1", "label": "豆", "amount_jpy": "-1"}),
    ],
)
def test_constraints_reject_invalid_rows(database, table, record) -> None:
    _seed(database)
    with pytest.raises(psycopg.errors.IntegrityError):
        DbRepository(database, table).append(record)


def test_activity_items_item_xor_custom_name_and_uniqueness(database) -> None:
    _seed(database)
    DbRepository(database, "items").append(
        {"item_id": "i1", "owner_id": "u1", "name": "ミル", "category": "grinder", "storage": "clubroom"}
    )
    repo = DbRepository(database, "activity_items")
    repo.append({"activity_id": "a1", "item_id": "i1", "updated_at": NOW})
    with pytest.raises(psycopg.errors.UniqueViolation):
        repo.append({"activity_id": "a1", "item_id": "i1", "updated_at": NOW})
    with pytest.raises(psycopg.errors.CheckViolation):
        repo.append({"activity_id": "a1", "item_id": "i1", "custom_name": "x", "updated_at": NOW})
    with pytest.raises(psycopg.errors.CheckViolation):
        repo.append({"activity_id": "a1", "updated_at": NOW})


def test_update_missing_row_raises(database) -> None:
    _seed(database)
    with pytest.raises(RowNotFoundError):
        DbRepository(database, "users").update_by_key("discord_user_id", "ghost", {"name": "x"})


def test_update_changes_only_given_columns(database) -> None:
    _seed(database)
    repo = DbRepository(database, "users")
    repo.update_by_key("discord_user_id", "u2", {"is_active": "FALSE"})
    row = repo.read_where({"discord_user_id": "u2"})[0]
    assert (row["is_active"], row["name"]) == ("FALSE", "B")


def test_unknown_column_is_rejected_before_sql(database) -> None:
    with pytest.raises(ValueError):
        DbRepository(database, "users").read_where({"name; DROP TABLE users": "x"})


def test_upsert_rsvp_inserts_then_updates(database) -> None:
    _seed(database)
    repo = DbRepository(database, "rsvps")
    keys = (["activity_id", "discord_user_id"], ["a1", "u2"])
    repo.upsert_by_keys(*keys, {"status": "attending", "updated_at": NOW})
    repo.upsert_by_keys(*keys, {"status": "absent", "updated_at": NOW})
    rows = repo.read_all()
    assert len(rows) == 1 and rows[0]["status"] == "absent"


def test_concurrent_upserts_leave_one_row(database) -> None:
    """出欠登録の集中(同じ人が連打・複数端末)でも1行に収まり、例外にならない。"""
    _seed(database)
    repo = DbRepository(database, "rsvps")
    errors: list[Exception] = []

    def worker(status: str) -> None:
        try:
            repo.upsert_by_keys(
                ["activity_id", "discord_user_id"], ["a1", "u2"], {"status": status, "updated_at": NOW}
            )
        except Exception as exc:  # noqa: BLE001
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(s,)) for s in ["attending", "absent", "undecided"] * 8]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert errors == []
    assert len(repo.read_all()) == 1


def test_append_many_is_all_or_nothing(database) -> None:
    repo = DbRepository(database, "users")
    with pytest.raises(psycopg.errors.IntegrityError):
        repo.append_many(
            [
                {"discord_user_id": "ok", "name": "ok", "role": "member"},
                {"discord_user_id": "bad", "name": "bad", "role": "king"},
            ]
        )
    assert repo.read_where({"discord_user_id": "ok"}) == []


def test_replace_where_swaps_assignees_in_one_transaction(database) -> None:
    _seed(database)
    DbRepository(database, "tasks").append(
        {
            "task_id": "t1",
            "title": "買い出し",
            "visibility": "member",
            "created_by": "u1",
            "created_at": NOW,
            "updated_at": NOW,
        }
    )
    repo = DbRepository(database, "task_assignees")
    repo.replace_where({"task_id": "t1"}, [{"member_id": "u1"}, {"label": "会計部門"}])
    repo.replace_where({"task_id": "t1"}, [{"member_id": "u2"}])
    rows = repo.read_where({"task_id": "t1"})
    assert [r["member_id"] for r in rows] == ["u2"]
    with pytest.raises(psycopg.errors.CheckViolation):
        repo.replace_where({"task_id": "t1"}, [{"member_id": "u1", "label": "x"}])
    # 失敗した入れ替えは丸ごと取り消され、直前の状態が残る
    assert [r["member_id"] for r in repo.read_where({"task_id": "t1"})] == ["u2"]


def test_reminder_log_blocks_duplicate_send(database) -> None:
    _seed(database)
    DbRepository(database, "tasks").append(
        {"task_id": "t1", "title": "x", "visibility": "member", "created_by": "u1", "created_at": NOW, "updated_at": NOW}
    )
    repo = DbRepository(database, "reminder_log")
    row = {"task_id": "t1", "offset_key": "-1d", "channel": "discord", "member_id": "u1"}
    repo.append(row)
    with pytest.raises(psycopg.errors.UniqueViolation):
        repo.append(row)


# ---- audit_log(変更の履歴) -------------------------------------------------
def _audit(database, table=None):
    with database.connection() as conn:
        q = "SELECT actor_id, table_name, row_key, operation, before, after FROM audit_log"
        params = ()
        if table:
            q += " WHERE table_name = %s"
            params = (table,)
        return conn.execute(q + " ORDER BY id", params).fetchall()


def test_repository_writes_leave_audit_rows_with_the_actor(database):
    from db.audit import set_actor
    from db.repository import DbRepository

    repo = DbRepository(database, "users")
    set_actor("u-actor")
    repo.append({"discord_user_id": "u1", "name": "山田 太郎", "role": "member"})
    repo.update_by_key("discord_user_id", "u1", {"name": "山田 次郎"})
    repo.upsert_by_key("discord_user_id", "u1", {"name": "山田 次郎", "role": "member", "grade": "26B"})

    rows = _audit(database, "users")
    assert [r[3] for r in rows] == ["insert", "update", "update"]
    assert all(r[0] == "u-actor" and r[2] == "u1" for r in rows)
    assert rows[1][4]["name"] == "山田 太郎" and rows[1][5]["name"] == "山田 次郎"
    assert rows[2][5]["grade"] == "26B"


def test_delete_and_replace_where_are_audited_without_noise(database):
    from db.audit import set_actor
    from db.repository import DbRepository

    set_actor("u-actor")
    users = DbRepository(database, "users")
    users.append({"discord_user_id": "u1", "name": "A", "role": "member"})
    assert users.delete_by_keys(["discord_user_id"], ["u1"]) == 1
    rows = _audit(database, "users")
    assert [r[3] for r in rows] == ["insert", "delete"]
    assert rows[1][4]["name"] == "A" and rows[1][5] is None


def test_excluded_tables_are_not_audited(database):
    from db.repository import DbRepository

    DbRepository(database, "sync_runs").append({"status": "running"})
    assert _audit(database) == []
