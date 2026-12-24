from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from auth.dependencies import get_auth_settings, get_current_user
from auth.session import SessionSigner
from errors import install_exception_handlers
from repositories import (
    get_activities_repository,
    get_attendance_checks_repository,
    get_users_repository,
)
from routers.attendance_checks import router as checks_router
from routers.users import router as users_router
from sheets.schemas import Role, User
from timeutil import JST


class MemRepo:
    """DbRepository と同じ呼び口(文字列の dict)だけを持つ、テスト用の入れ物。"""

    def __init__(self, rows=None):
        self.rows = [dict(r) for r in rows or []]

    def read_all(self):
        return [dict(r) for r in self.rows]

    def read_where(self, equals):
        return [dict(r) for r in self.rows if all(r.get(k) == v for k, v in equals.items())]

    def update_by_key(self, key, value, record):
        for r in self.rows:
            if r[key] == value:
                r.update(record)
                return
        raise KeyError(value)

    def replace_where(self, equals, records):
        self.rows = [r for r in self.rows if not all(r.get(k) == v for k, v in equals.items())]
        self.rows += [{**equals, **r} for r in records]


def _user(uid="u1", role=Role.MEMBER, active=True) -> User:
    return User(discord_user_id=uid, name=f"name-{uid}", role=role, is_active=active, locale="ja")


def _urow(uid, role="member", active="TRUE"):
    return {
        "discord_user_id": uid, "name": f"name-{uid}", "role": role, "is_active": active,
        "locale": "ja", "registered_at": "2026-01-01T00:00:00+09:00", "grade": "", "name_kana": "",
    }


def _arow(aid, starts, minutes=120, active="TRUE"):
    return {
        "activity_id": aid, "starts_at": starts.isoformat(), "duration_min": str(minutes),
        "location": "", "title": "活動", "description": "", "target": "", "owner_id": "u1",
        "tasks": "", "note": "", "announce_message_id": "", "is_active": active,
    }


def _client(me, users, acts=None, checks=None):
    app = FastAPI()
    install_exception_handlers(app)
    app.state.signer = SessionSigner("t")
    app.include_router(users_router)
    app.include_router(checks_router)
    app.dependency_overrides[get_current_user] = lambda: me
    app.dependency_overrides[get_auth_settings] = lambda: SimpleNamespace()
    app.dependency_overrides[get_users_repository] = lambda: users
    app.dependency_overrides[get_activities_repository] = lambda: acts
    app.dependency_overrides[get_attendance_checks_repository] = lambda: checks
    return TestClient(app)


def test_admin_can_deactivate_and_reactivate():
    users = MemRepo([_urow("a", "admin"), _urow("m")])
    c = _client(_user("a", Role.ADMIN), users)
    r = c.patch("/api/users/m/active", json={"is_active": False})
    assert r.status_code == 200 and r.json()["is_active"] is False
    assert users.rows[1]["is_active"] == "FALSE"
    assert c.patch("/api/users/m/active", json={"is_active": True}).json()["is_active"] is True


@pytest.mark.parametrize("role", [Role.OFFICER, Role.MEMBER])
def test_only_admin_can_change_active(role):
    users = MemRepo([_urow("m")])
    c = _client(_user("x", role), users)
    assert c.patch("/api/users/m/active", json={"is_active": False}).status_code == 403


def test_admin_cannot_deactivate_self_and_unknown_is_404():
    users = MemRepo([_urow("a", "admin")])
    c = _client(_user("a", Role.ADMIN), users)
    assert c.patch("/api/users/a/active", json={"is_active": False}).status_code == 400
    assert c.patch("/api/users/zz/active", json={"is_active": False}).status_code == 404


def _now():
    return datetime.now(JST)


def test_any_member_can_save_check_during_activity():
    users = MemRepo([_urow("u1"), _urow("u2"), _urow("u3")])
    acts = MemRepo([_arow("a1", _now() - timedelta(minutes=10))])
    checks = MemRepo()
    c = _client(_user("u1"), users, acts, checks)
    body = {"entries": [
        {"discord_user_id": "u1", "present": True},
        {"discord_user_id": "u2", "present": False},
        {"discord_user_id": "u1", "present": False},  # 重複は先のものだけ
    ]}
    r = c.put("/api/attendance-checks/a1", json=body)
    assert r.status_code == 200
    assert {(x["discord_user_id"], x["present"], x["checked_by"]) for x in r.json()["data"]} == {
        ("u1", True, "u1"), ("u2", False, "u1")}
    # 後から保存した方が残る(入れ替え)
    c2 = _client(_user("u3"), users, acts, checks)
    c2.put("/api/attendance-checks/a1", json={"entries": [{"discord_user_id": "u2", "present": True}]})
    got = c2.get("/api/attendance-checks/a1").json()
    assert [(x["discord_user_id"], x["checked_by"]) for x in got["data"]] == [("u2", "u3")]
    assert got["open"] is True


def test_check_closed_outside_window_and_unknowns():
    users = MemRepo([_urow("u1")])
    future = MemRepo([_arow("a1", _now() + timedelta(days=2))])
    past = MemRepo([_arow("a1", _now() - timedelta(days=2))])
    body = {"entries": [{"discord_user_id": "u1", "present": True}]}
    for acts in (future, past):
        c = _client(_user("u1"), users, acts, MemRepo())
        assert c.put("/api/attendance-checks/a1", json=body).status_code == 409
        assert c.get("/api/attendance-checks/a1").json()["open"] is False
    live = MemRepo([_arow("a1", _now())])
    c = _client(_user("u1"), users, live, MemRepo())
    bad = {"entries": [{"discord_user_id": "ghost", "present": True}]}
    assert c.put("/api/attendance-checks/a1", json=bad).status_code == 422
    assert c.put("/api/attendance-checks/nope", json=body).status_code == 404
