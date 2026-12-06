from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from auth.dependencies import get_auth_settings, get_bot_client, get_current_user
from auth.session import SessionSigner
from errors import install_exception_handlers
from repositories import get_budget_items_repository
from routers.budget_items import router as budget_items_router
from sheets.repository import SheetRepository
from sheets.schemas import Role, User

BUDGET_ITEMS_HEADER = ["budget_item_id", "activity_id", "label", "amount_jpy", "is_active"]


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
    def __init__(self) -> None:
        self.calls: list[tuple[str, dict]] = []

    async def create_message(self, channel_id: str, payload: dict) -> dict:
        self.calls.append((channel_id, payload))
        return {"id": "msg-1"}


def _build_client(repo, user: User) -> TestClient:
    app = FastAPI()
    install_exception_handlers(app)
    app.state.signer = SessionSigner("test-secret")
    app.include_router(budget_items_router)
    app.dependency_overrides[get_budget_items_repository] = lambda: repo
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_bot_client] = lambda: FakeBotClient()
    app.dependency_overrides[get_auth_settings] = lambda: SimpleNamespace(
        discord_log_channel_id="log-channel-1"
    )
    return TestClient(app)


@pytest.fixture
def budget_items_repo(fake_client_factory) -> SheetRepository:
    sheet = fake_client_factory("budget_items", header=BUDGET_ITEMS_HEADER, rows=[])
    return SheetRepository(sheet, "budget_items")


def _create_payload(**overrides):
    payload = {"activity_id": "activity_1", "label": "豆", "amount_jpy": 1000}
    payload.update(overrides)
    return payload


def test_officer_can_create_budget_item(budget_items_repo):
    client = _build_client(budget_items_repo, _user(role=Role.OFFICER))

    response = client.post("/api/budget-items", json=_create_payload())

    assert response.status_code == 200
    body = response.json()
    assert body["activity_id"] == "activity_1"
    assert body["label"] == "豆"
    assert body["amount_jpy"] == 1000
    assert body["is_active"] is True
    assert body["budget_item_id"]

    stored = budget_items_repo.read_all()
    assert len(stored) == 1
    assert stored[0]["is_active"] == "TRUE"


def test_admin_can_create_budget_item(budget_items_repo):
    client = _build_client(budget_items_repo, _user(discord_user_id="a1", role=Role.ADMIN))

    response = client.post("/api/budget-items", json=_create_payload())

    assert response.status_code == 200


def test_member_cannot_create_budget_item(budget_items_repo):
    client = _build_client(budget_items_repo, _user(role=Role.MEMBER))

    response = client.post("/api/budget-items", json=_create_payload())

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "insufficient_role"


def test_multiple_budget_items_can_be_added_for_the_same_activity(budget_items_repo):
    client = _build_client(budget_items_repo, _user(role=Role.OFFICER))

    client.post("/api/budget-items", json=_create_payload(label="豆", amount_jpy=1000))
    client.post("/api/budget-items", json=_create_payload(label="フィルター", amount_jpy=500))

    stored = budget_items_repo.read_all()
    assert len(stored) == 2
    assert {row["label"] for row in stored} == {"豆", "フィルター"}


def test_delete_sets_is_active_false_without_removing_the_row(budget_items_repo):
    client = _build_client(budget_items_repo, _user(role=Role.OFFICER))
    budget_item_id = client.post("/api/budget-items", json=_create_payload()).json()["budget_item_id"]

    response = client.delete(f"/api/budget-items/{budget_item_id}")

    assert response.status_code == 200
    assert response.json()["is_active"] is False

    stored = budget_items_repo.read_all()
    assert len(stored) == 1
    assert stored[0]["budget_item_id"] == budget_item_id
    assert stored[0]["is_active"] == "FALSE"


def test_member_cannot_delete_budget_item(budget_items_repo):
    officer_client = _build_client(budget_items_repo, _user(discord_user_id="o1", role=Role.OFFICER))
    budget_item_id = officer_client.post("/api/budget-items", json=_create_payload()).json()["budget_item_id"]

    member_client = _build_client(budget_items_repo, _user(discord_user_id="m1", role=Role.MEMBER))
    response = member_client.delete(f"/api/budget-items/{budget_item_id}")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "insufficient_role"


def test_delete_unknown_budget_item_returns_404(budget_items_repo):
    client = _build_client(budget_items_repo, _user(role=Role.ADMIN))

    response = client.delete("/api/budget-items/does-not-exist")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "budget_item_not_found"


def test_list_budget_items_returns_created_rows(budget_items_repo):
    client = _build_client(budget_items_repo, _user(role=Role.OFFICER))
    client.post("/api/budget-items", json=_create_payload(label="豆", amount_jpy=1000))

    response = client.get("/api/budget-items")

    assert response.status_code == 200
    body = response.json()
    assert len(body["data"]) == 1
    assert body["data"][0]["label"] == "豆"


# --- 買い物(個数・単価・買った・担当者) ---

SHOPPING_HEADER = [*BUDGET_ITEMS_HEADER, "quantity", "unit_price_jpy", "purchased", "assignee_id"]


@pytest.fixture
def shopping_repo(fake_client_factory) -> SheetRepository:
    sheet = fake_client_factory("budget_items", header=SHOPPING_HEADER, rows=[])
    return SheetRepository(sheet, "budget_items")


def test_unit_price_and_quantity_compute_the_amount(shopping_repo):
    client = _build_client(shopping_repo, _user(role=Role.OFFICER))

    response = client.post(
        "/api/budget-items",
        json={"activity_id": "activity_1", "label": "水", "unit_price_jpy": 100, "quantity": 6},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["amount_jpy"] == 600
    assert body["quantity"] == 6
    assert body["purchased"] is False
    stored = shopping_repo.read_all()[0]
    assert stored["amount_jpy"] == "600"
    assert stored["unit_price_jpy"] == "100"
    assert stored["purchased"] == "FALSE"


def test_amount_or_unit_price_is_required(shopping_repo):
    client = _build_client(shopping_repo, _user(role=Role.OFFICER))

    response = client.post("/api/budget-items", json={"activity_id": "activity_1", "label": "水"})

    assert response.status_code == 422


def test_member_can_mark_purchased_and_claim(shopping_repo):
    officer = _build_client(shopping_repo, _user(role=Role.OFFICER))
    item_id = officer.post(
        "/api/budget-items",
        json={"activity_id": "activity_1", "label": "水", "unit_price_jpy": 100, "quantity": 2},
    ).json()["budget_item_id"]
    member = _build_client(shopping_repo, _user(discord_user_id="u2", role=Role.MEMBER))

    response = member.patch(f"/api/budget-items/{item_id}", json={"purchased": True, "assignee_id": "u2"})

    assert response.status_code == 200
    assert response.json()["purchased"] is True
    stored = shopping_repo.read_all()[0]
    assert stored["purchased"] == "TRUE"
    assert stored["assignee_id"] == "u2"


def test_changing_quantity_recomputes_the_amount(shopping_repo):
    client = _build_client(shopping_repo, _user(role=Role.OFFICER))
    item_id = client.post(
        "/api/budget-items",
        json={"activity_id": "activity_1", "label": "水", "unit_price_jpy": 100, "quantity": 2},
    ).json()["budget_item_id"]

    body = client.patch(f"/api/budget-items/{item_id}", json={"quantity": 5}).json()

    assert body["amount_jpy"] == 500
    assert shopping_repo.read_all()[0]["amount_jpy"] == "500"


def test_legacy_rows_without_new_columns_still_parse():
    from sheets.parsing import parse_records
    from sheets.schemas import BudgetItem

    result = parse_records(
        [{"budget_item_id": "b1", "activity_id": "a1", "label": "豆", "amount_jpy": "1000", "is_active": "TRUE"}],
        BudgetItem,
    )

    assert not result.invalid
    assert result.valid[0].quantity == 1
    assert result.valid[0].purchased is False


def test_item_can_be_added_as_already_purchased(shopping_repo):
    client = _build_client(shopping_repo, _user(role=Role.OFFICER))

    body = client.post(
        "/api/budget-items",
        json={"activity_id": "activity_1", "label": "ドリッパー", "amount_jpy": 2500, "purchased": True},
    ).json()

    assert body["purchased"] is True
    assert body["amount_jpy"] == 2500
    assert shopping_repo.read_all()[0]["purchased"] == "TRUE"
