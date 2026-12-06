from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from auth.dependencies import get_auth_settings, get_bot_client, get_current_user
from auth.session import SessionSigner
from errors import install_exception_handlers
from repositories import get_shopping_presets_repository
from routers.shopping_presets import router
from sheets.repository import SheetRepository
from sheets.schemas import Role, User

HEADER = ["preset_id", "label", "unit_price_jpy", "default_quantity", "is_active"]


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
    app.dependency_overrides[get_shopping_presets_repository] = lambda: repo
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_bot_client] = lambda: FakeBotClient()
    app.dependency_overrides[get_auth_settings] = lambda: SimpleNamespace(discord_log_channel_id="c")
    return TestClient(app)


@pytest.fixture
def repo(fake_client_factory) -> SheetRepository:
    return SheetRepository(fake_client_factory("shopping_presets", header=HEADER, rows=[]), "shopping_presets")


def test_officer_creates_lists_updates_and_deletes(repo):
    client = _client(repo, Role.OFFICER)
    created = client.post("/api/shopping-presets", json={"label": "水 2L", "unit_price_jpy": 180, "default_quantity": 6}).json()
    assert created["default_quantity"] == 6

    listed = client.get("/api/shopping-presets").json()["data"]
    assert [p["label"] for p in listed] == ["水 2L"]

    updated = client.put(f"/api/shopping-presets/{created['preset_id']}", json={"label": "水 2L", "unit_price_jpy": 200})
    assert updated.json()["unit_price_jpy"] == 200

    deleted = client.delete(f"/api/shopping-presets/{created['preset_id']}")
    assert deleted.json()["is_active"] is False
    assert repo.read_all()[0]["is_active"] == "FALSE"


def test_member_can_read_but_not_write(repo):
    client = _client(repo, Role.MEMBER)

    assert client.get("/api/shopping-presets").status_code == 200
    assert client.post("/api/shopping-presets", json={"label": "水", "unit_price_jpy": 1}).status_code == 403


def test_update_unknown_preset_is_404(repo):
    client = _client(repo, Role.OFFICER)

    assert client.put("/api/shopping-presets/nope", json={"label": "x", "unit_price_jpy": 1}).status_code == 404
