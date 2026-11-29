from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from auth.dependencies import get_auth_settings, get_bot_client, get_current_user
from errors import install_exception_handlers
from repositories import get_items_repository
from routers.items import router as items_router
from sheets.repository import SheetRepository
from sheets.schemas import CIRCLE_OWNER_ID, Role, User

ITEMS_HEADER = [
    "item_id",
    "owner_id",
    "name",
    "maker",
    "category",
    "storage",
    "note",
    "is_active",
    "quantity",
]


def _user(**overrides) -> User:
    defaults = dict(
        discord_user_id="u1",
        name="Alice",
        role=Role.MEMBER,
        is_active=True,
        locale="ja",
        registered_at="2026-01-01T00:00:00+09:00",
    )
    defaults.update(overrides)
    return User(**defaults)


class FakeBotClient:
    async def create_message(self, channel_id: str, payload: dict) -> dict:
        return {"id": "msg-1"}


def _client(repo, user: User) -> TestClient:
    app = FastAPI()
    install_exception_handlers(app)
    app.include_router(items_router)
    app.dependency_overrides[get_items_repository] = lambda: repo
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_bot_client] = lambda: FakeBotClient()
    app.dependency_overrides[get_auth_settings] = lambda: SimpleNamespace(discord_log_channel_id="log")
    return TestClient(app)


@pytest.fixture
def items_repo(fake_client_factory) -> SheetRepository:
    return SheetRepository(fake_client_factory("items", header=ITEMS_HEADER, rows=[]), "items")


def _entry(**overrides):
    entry = {"name": "V60", "maker": "Hario", "category": "dripper", "storage": "owner", "quantity": 1}
    entry.update(overrides)
    return entry


def test_bulk_creates_rows_with_quantity(items_repo):
    client = _client(items_repo, _user())

    response = client.post(
        "/api/items/bulk",
        json={"items": [_entry(quantity=3), _entry(name="Comandante", category="grinder")]},
    )

    assert response.status_code == 200
    assert [i["quantity"] for i in response.json()] == [3, 1]
    stored = items_repo.read_all()
    assert len(stored) == 2
    assert stored[0]["quantity"] == "3"
    assert stored[0]["owner_id"] == "u1"


def test_bulk_merges_into_existing_row_of_same_owner_key_and_storage(items_repo):
    client = _client(items_repo, _user())
    client.post("/api/items/bulk", json={"items": [_entry(quantity=2)]})

    # 表記ゆれ(全角・大文字小文字・空白)でも同一品として加算される
    response = client.post(
        "/api/items/bulk", json={"items": [_entry(name="ｖ60 ", maker="HARIO", quantity=3)]}
    )

    assert response.status_code == 200
    assert response.json()[0]["quantity"] == 5
    stored = items_repo.read_all()
    assert len(stored) == 1
    assert stored[0]["quantity"] == "5"


def test_bulk_does_not_merge_when_storage_differs(items_repo):
    client = _client(items_repo, _user())
    client.post("/api/items/bulk", json={"items": [_entry(storage="owner")]})

    client.post("/api/items/bulk", json={"items": [_entry(storage="clubroom")]})

    assert len(items_repo.read_all()) == 2


def test_bulk_does_not_merge_with_other_owners_row(items_repo):
    _client(items_repo, _user(discord_user_id="u2")).post("/api/items/bulk", json={"items": [_entry()]})

    _client(items_repo, _user(discord_user_id="u1")).post("/api/items/bulk", json={"items": [_entry()]})

    assert len(items_repo.read_all()) == 2


def test_bulk_sums_duplicates_within_request(items_repo):
    client = _client(items_repo, _user())

    response = client.post(
        "/api/items/bulk", json={"items": [_entry(quantity=1), _entry(quantity=2)]}
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["quantity"] == 3


def test_bulk_rejects_non_positive_quantity_without_writing(items_repo):
    client = _client(items_repo, _user())

    response = client.post(
        "/api/items/bulk", json={"items": [_entry(), _entry(name="X", quantity=0)]}
    )

    assert response.status_code == 422
    assert items_repo.read_all() == []


def test_bulk_member_cannot_set_circle_owner(items_repo):
    client = _client(items_repo, _user(role=Role.MEMBER))

    response = client.post("/api/items/bulk", json={"items": [_entry()], "owner_id": CIRCLE_OWNER_ID})

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "owner_not_allowed"


def test_missing_quantity_column_value_defaults_to_one(fake_client_factory):
    repo = SheetRepository(
        fake_client_factory(
            "items",
            header=ITEMS_HEADER,
            rows=[["i1", "u1", "V60", "Hario", "dripper", "owner", "", "TRUE"]],
        ),
        "items",
    )

    response = _client(repo, _user()).get("/api/items")

    assert response.json()["data"][0]["quantity"] == 1
