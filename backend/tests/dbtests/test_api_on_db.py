"""DB を正にした状態で、実際の FastAPI ルータを通して主要な流れを確かめる(契約が変わっていないこと)。"""

from __future__ import annotations

from types import SimpleNamespace

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from auth.dependencies import get_auth_settings, get_bot_client, get_current_user
from db.adapters import (
    ActivitiesDbRepository,
    AssignmentsDbRepository,
    BudgetItemsDbRepository,
    UsersDbRepository,
)
from db.repository import DbRepository
from errors import install_exception_handlers
from routers.activities import router as activities_router
from routers.assignments import router as assignments_router
from routers.attendance import router as attendance_router
from routers.budget_items import router as budget_items_router
from routers.tasks import router as tasks_router
from routers.users import router as users_router
from sheets.schemas import Role, User


class FakeBot:
    async def send_direct_message(self, *a, **k): ...
    async def create_message(self, *a, **k):
        return {"id": "m"}


def _user(uid: str, role: Role) -> User:
    return User(discord_user_id=uid, name=uid.upper(), role=role, is_active=True, registered_at="2026-01-01T00:00:00+09:00")


@pytest.fixture
def api(database):
    app = FastAPI()
    install_exception_handlers(app)
    for r in (users_router, activities_router, attendance_router, assignments_router, budget_items_router, tasks_router):
        app.include_router(r)
    s = app.state
    s.sheets_client = None  # main.py と同じ: DB を使うときは Sheets クライアントを持たない
    s.users_repo = UsersDbRepository(database)
    s.items_repo = DbRepository(database, "items")
    s.activities_repo = ActivitiesDbRepository(database)
    s.attendance_repo = DbRepository(database, "rsvps")
    s.assignments_repo = AssignmentsDbRepository(database)
    s.budget_items_repo = BudgetItemsDbRepository(database)
    s.tasks_repo = DbRepository(database, "tasks")
    s.task_assignees_repo = DbRepository(database, "task_assignees")
    s.task_presets_repo = DbRepository(database, "task_presets")
    s.shopping_presets_repo = DbRepository(database, "shopping_presets")
    current = {"user": _user("u1", Role.ADMIN)}
    app.dependency_overrides[get_current_user] = lambda: current["user"]
    app.dependency_overrides[get_bot_client] = lambda: FakeBot()
    app.dependency_overrides[get_auth_settings] = lambda: SimpleNamespace(
        discord_log_channel_id="log", discord_announce_channel_id="ann", discord_confirm_announce_channel_id="c"
    )
    users = s.users_repo
    users.append({"discord_user_id": "u1", "name": "U1", "role": "admin", "is_active": "TRUE"})
    users.append({"discord_user_id": "u2", "name": "U2", "role": "member", "is_active": "TRUE"})
    client = TestClient(app)
    client.as_user = lambda u: current.update(user=u)  # type: ignore[attr-defined]
    return client


def _make_activity(api) -> str:
    r = api.post(
        "/api/activities",
        json={
            "starts_at": "2026-12-20T13:30:00+09:00", "duration_min": 150, "title": "抽出会",
            "owner_id": "u1", "target": "イベント参加者、見学者", "tasks": "会場予約",
        },
    )
    assert r.status_code == 200, r.text
    return r.json()["activity_id"]


def test_circle_is_hidden_from_user_list(api):
    ids = [u["discord_user_id"] for u in api.get("/api/users").json()["data"]]
    assert sorted(ids) == ["u1", "u2"]


def test_activity_roundtrip_keeps_target_and_tasks(api):
    aid = _make_activity(api)
    [a] = api.get("/api/activities").json()["data"]
    assert (a["activity_id"], a["target"], a["tasks"]) == (aid, "イベント参加者、見学者", "会場予約")
    r = api.patch(f"/api/activities/{aid}", json={"target": "1年生のみ"})
    assert r.status_code == 200
    assert api.get("/api/activities").json()["data"][0]["target"] == "1年生のみ"
    assert api.get("/api/activities/current-window").json()["data"][0]["activity_id"] == aid


def test_rsvp_upsert_and_unknown_activity_is_a_clean_error(api):
    aid = _make_activity(api)
    api.as_user(_user("u2", Role.MEMBER))
    assert api.put(f"/api/attendance/{aid}", json={"status": "attending"}).status_code == 200
    assert api.put(f"/api/attendance/{aid}", json={"status": "absent"}).status_code == 200
    rows = api.get("/api/attendance").json()["data"]
    assert [(r["discord_user_id"], r["status"]) for r in rows] == [("u2", "absent")]
    r = api.put("/api/attendance/nope", json={"status": "attending"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"


def test_assignment_add_replace_remove_and_history(api, database):
    aid = _make_activity(api)
    DbRepository(database, "items").append(
        {"item_id": "i1", "owner_id": "CIRCLE", "name": "ミル", "category": "grinder", "storage": "clubroom", "quantity": "3"}
    )
    assert api.post("/api/assignments", json={"activity_id": aid, "item_id": "i1", "quantity": 1}).status_code == 200
    assert api.post("/api/assignments", json={"activity_id": aid, "item_id": "i1", "quantity": 2}).status_code == 200
    assert api.post("/api/assignments", json={"activity_id": aid, "custom_name": "お菓子"}).status_code == 200
    cur = api.get("/api/assignments/current").json()
    assert sorted((s["item_id"] or s["custom_name"], s["quantity"]) for s in cur) == [("i1", 2), ("お菓子", 1)]
    assert api.post("/api/assignments/remove", json={"activity_id": aid, "item_id": "i1"}).status_code == 200
    assert [s["custom_name"] for s in api.get("/api/assignments/current").json()] == ["お菓子"]
    with psycopg.connect(database._url) as conn:
        ops = [r[0] for r in conn.execute("SELECT operation FROM audit_log WHERE table_name='activity_items' ORDER BY id")]
    assert ops == ["insert", "update", "insert", "delete"]


def test_budget_lines_and_shopping_lines_share_one_list(api):
    aid = _make_activity(api)
    a = api.post("/api/budget-items", json={"activity_id": aid, "label": "会場費", "amount_jpy": 500}).json()
    b = api.post("/api/budget-items", json={"activity_id": aid, "label": "豆", "unit_price_jpy": 1000, "quantity": 2}).json()
    c = api.post("/api/budget-items", json={"activity_id": aid, "label": "紙コップ", "amount_jpy": 300, "purchased": True}).json()
    rows = {r["label"]: r for r in api.get("/api/budget-items").json()["data"]}
    assert rows["会場費"]["amount_jpy"] == 500 and rows["会場費"]["unit_price_jpy"] is None
    assert rows["豆"]["amount_jpy"] == 2000 and rows["豆"]["quantity"] == 2
    assert rows["紙コップ"]["purchased"] is True  # 単価なしでも「買った」は失われない
    # 個数を変えると金額も追従する
    assert api.patch(f"/api/budget-items/{b['budget_item_id']}", json={"quantity": 3}).status_code == 200
    rows = {r["label"]: r for r in api.get("/api/budget-items").json()["data"]}
    assert rows["豆"]["amount_jpy"] == 3000
    # 予算の行に「買った」を付けると、買い物の行へ移る(一覧からは消えない)
    assert api.patch(f"/api/budget-items/{a['budget_item_id']}", json={"purchased": True}).status_code == 200
    rows = {r["label"]: r for r in api.get("/api/budget-items").json()["data"]}
    assert rows["会場費"]["purchased"] is True and rows["会場費"]["amount_jpy"] == 500
    assert len(rows) == 3
    assert api.delete(f"/api/budget-items/{c['budget_item_id']}").status_code == 200
    assert "紙コップ" not in {r["label"] for r in api.get("/api/budget-items").json()["data"] if r["is_active"]}


def test_task_assignees_replaced_in_one_transaction(api):
    r = api.post("/api/tasks", json={
        "title": "買い出し", "due_at": "2026-12-19T10:00:00+09:00", "visibility": "member",
        "assignees": [{"member_id": "u1"}, {"label": "会計部門"}],
    })
    assert r.status_code == 200, r.text
    tid = r.json()["task_id"]
    r = api.patch(f"/api/tasks/{tid}", json={"assignees": [{"member_id": "u2"}]})
    assert r.status_code == 200, r.text
    [t] = [t for t in api.get("/api/tasks").json()["data"] if t["task_id"] == tid]
    assert t["assignees"] == [{"member_id": "u2", "label": None}]
