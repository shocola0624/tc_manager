from __future__ import annotations

import psycopg

from db.importer import import_sheets, split_target

T0 = "2026-12-01T10:00:00+09:00"
T1 = "2026-12-01T11:00:00+09:00"


def _sheets() -> dict[str, list[dict[str, str]]]:
    return {
        "users": [
            {"discord_user_id": "u1", "name": "A", "role": "admin", "is_active": "TRUE"},
            {"discord_user_id": "u2", "name": "B", "role": "member", "is_active": "TRUE"},
            {"discord_user_id": "u3", "name": "C", "role": "king", "is_active": "TRUE"},  # 不正なコード値
        ],
        "items": [
            {"item_id": "i1", "owner_id": "u1", "name": "ミル", "category": "grinder", "storage": "clubroom"},
            {"item_id": "i2", "owner_id": "CIRCLE", "name": "ケトル", "category": "kettle", "storage": "clubroom"},
            {"item_id": "i3", "owner_id": "ghost", "name": "謎", "category": "other", "storage": "owner"},
        ],
        "activities": [
            {
                "activity_id": "a1", "starts_at": "2026-12-10T13:30:00+09:00", "duration_min": "150",
                "title": "抽出会", "owner_id": "u1", "target": "イベント参加者、見学者",
                "tasks": "会場予約\n豆の発注、清掃",
            },
        ],
        "attendance": [
            {"activity_id": "a1", "discord_user_id": "u2", "status": "attending", "updated_at": T0},
            {"activity_id": "zz", "discord_user_id": "u2", "status": "absent", "updated_at": T0},
        ],
        "assignments": [
            {"timestamp": T0, "activity_id": "a1", "item_id": "i1", "action": "add", "actor_id": "u1", "assignee_id": "u2"},
            {"timestamp": T1, "activity_id": "a1", "item_id": "i1", "action": "remove", "actor_id": "u1"},
            {"timestamp": T0, "activity_id": "a1", "item_id": "i2", "action": "add", "actor_id": "u1", "quantity": "2"},
            {"timestamp": T0, "activity_id": "a1", "custom_name": "お菓子", "action": "add", "actor_id": "u2", "assignee_id": "ghost"},
        ],
        "budget_items": [
            {"budget_item_id": "b1", "activity_id": "a1", "label": "豆", "amount_jpy": "1000"},
            {"budget_item_id": "b2", "activity_id": "a1", "label": "紙コップ", "amount_jpy": "300", "quantity": "3", "unit_price_jpy": "100"},
        ],
        "tasks": [
            {"task_id": "t1", "title": "買い出し", "visibility": "member", "due_at": T1, "created_by": "u1", "created_at": T0, "updated_at": T0},
        ],
        "task_assignees": [
            {"task_id": "t1", "member_id": "u2"},
            {"task_id": "t1", "label": "会計部門"},
        ],
        "task_presets": [{"preset_id": "p1", "title": "会場予約"}],
        "shopping_presets": [{"preset_id": "s1", "label": "豆", "unit_price_jpy": "1000"}],
        "reminder_log": [{"task_id": "t1", "offset_key": "-1d", "channel": "discord", "member_id": "u2", "sent_at": T0}],
    }


def _count(database, table: str) -> int:
    with psycopg.connect(database._url) as conn:
        return conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]


def test_split_target() -> None:
    assert split_target("イベント参加者、見学者") == (True, "見学者")
    assert split_target("イベント参加者") == (True, "")
    assert split_target("1年生のみ") == (False, "1年生のみ")


def test_dry_run_reports_but_writes_nothing(database) -> None:
    with psycopg.connect(database._url) as conn:
        report = import_sheets(conn, _sheets())
    assert report.imported["users"] == 2
    assert _count(database, "users") == 1  # 0001 で作った CIRCLE のみ
    assert _count(database, "activities") == 0


def test_commit_imports_and_reports_bad_rows(database) -> None:
    with psycopg.connect(database._url) as conn:
        report = import_sheets(conn, _sheets(), commit=True)
    text = report.render()
    # 不正なコード値・所有者不在・参照切れ・存在しない担当者は、黙って直さずレポートに出る
    for needle in ["users [行4]", "items [i3]", "attendance [zz/u2]", "担当者 ghost"]:
        assert needle in text, text
    assert _count(database, "users") == 3  # CIRCLE + u1 + u2
    assert _count(database, "items") == 2
    assert _count(database, "rsvps") == 1
    with psycopg.connect(database._url) as conn:
        a = conn.execute("SELECT target_participants, target_note FROM activities").fetchone()
        assert a == (True, "見学者")
        # 畳み込み: i1 は最後が remove なので入らない。i2 と手入力のお菓子が入る
        items = conn.execute("SELECT item_id, custom_name, quantity, assignee_id FROM activity_items ORDER BY id").fetchall()
        assert sorted(items, key=str) == sorted([("i2", None, 2, None), (None, "お菓子", 1, None)], key=str)
        # 原本のログは全件残る
        assert conn.execute("SELECT count(*) FROM audit_log WHERE operation='legacy_import'").fetchone()[0] == 4
        # 旧 activities.tasks は3行の tasks になり、tasks シートの1件と合わせて4
        assert conn.execute("SELECT count(*) FROM tasks WHERE related_activity_id='a1'").fetchone()[0] == 3
        assert conn.execute("SELECT count(*) FROM tasks").fetchone()[0] == 4
        assert conn.execute("SELECT count(*) FROM shopping_lines").fetchone()[0] == 1
        assert conn.execute("SELECT count(*) FROM budget_lines").fetchone()[0] == 1
        assert conn.execute("SELECT count(*) FROM task_assignees").fetchone()[0] == 2
        assert conn.execute("SELECT count(*) FROM reminder_log").fetchone()[0] == 1


def test_second_commit_fails_whole_import(database) -> None:
    """二重実行は主キー重複で失敗し、途中まで入ることはない。"""
    with psycopg.connect(database._url) as conn:
        import_sheets(conn, _sheets(), commit=True)
    before = _count(database, "items")
    try:
        with psycopg.connect(database._url) as conn:
            import_sheets(conn, _sheets(), commit=True)
    except psycopg.errors.UniqueViolation:
        pass
    else:
        raise AssertionError("二重実行が通ってしまった")
    assert _count(database, "items") == before
