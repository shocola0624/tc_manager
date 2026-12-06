from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from auth.dependencies import get_auth_settings, get_bot_client, get_current_user
from auth.session import SessionSigner
from errors import install_exception_handlers
from repositories import get_task_presets_repository
from routers.task_presets import router
from sheets.repository import SheetRepository
from sheets.schemas import Role, User

HEADER = ["preset_id", "title", "due_offset_days", "due_time", "assignee_id", "is_active"]


class FakeBotClient:
    async def create_message(self, channel_id: str, payload: dict) -> dict:
        return {"id": "m"}


def _client(repo, role: Role) -> TestClient:
    user = User(
        discord_user_id="u1", name="A", role=role, is_active=True, locale="ja",
        registered_at="2026-01-01T00:00:00+09:00",
    )
    app = FastAPI()
    install_exception_handlers(app)
    app.state.signer = SessionSigner("s")
    app.include_router(router)
    app.dependency_overrides[get_task_presets_repository] = lambda: repo
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_bot_client] = lambda: FakeBotClient()
    app.dependency_overrides[get_auth_settings] = lambda: SimpleNamespace(discord_log_channel_id="c")
    return TestClient(app)


@pytest.fixture
def repo(fake_client_factory) -> SheetRepository:
    return SheetRepository(fake_client_factory("task_presets", header=HEADER, rows=[]), "task_presets")


def test_officer_creates_lists_updates_and_deletes(repo):
    client = _client(repo, Role.OFFICER)
    created = client.post("/api/task-presets", json={"title": "会場の予約確認", "due_offset_days": -1, "due_time": "12:00"}).json()
    assert created["due_offset_days"] == -1
    nodl = client.post("/api/task-presets", json={"title": "鍵を借りる"}).json()
    assert nodl["due_offset_days"] is None

    listed = client.get("/api/task-presets").json()["data"]
    assert [p["title"] for p in listed] == ["会場の予約確認", "鍵を借りる"]

    updated = client.put(f"/api/task-presets/{created['preset_id']}", json={"title": "会場の予約確認", "due_offset_days": -2})
    assert updated.json()["due_offset_days"] == -2

    deleted = client.delete(f"/api/task-presets/{created['preset_id']}")
    assert deleted.json()["is_active"] is False
    assert repo.read_all()[0]["is_active"] == "FALSE"


def test_member_can_read_but_not_write(repo):
    client = _client(repo, Role.MEMBER)

    assert client.get("/api/task-presets").status_code == 200
    assert client.post("/api/task-presets", json={"title": "x"}).status_code == 403


def test_update_unknown_preset_is_404(repo):
    client = _client(repo, Role.OFFICER)

    assert client.put("/api/task-presets/nope", json={"title": "x"}).status_code == 404
