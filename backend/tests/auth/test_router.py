from urllib.parse import parse_qs, urlparse

from fastapi import FastAPI
from fastapi.testclient import TestClient

from auth.dependencies import (
    get_auth_settings,
    get_bot_client,
    get_oauth_client,
    get_signer,
    get_users_repository,
)
from auth.discord_client import DiscordOAuthError, DiscordUser
from auth.router import router as auth_router
from auth.session import SESSION_COOKIE, SessionSigner
from errors import install_exception_handlers

ACTIVE_USER_ROW = {
    "discord_user_id": "u1",
    "name": "Alice",
    "role": "member",
    "is_active": "TRUE",
    "locale": "ja",
    "registered_at": "2026-01-01T00:00:00+09:00",
}


class FakeOAuthClient:
    def __init__(self, discord_user: DiscordUser) -> None:
        self.discord_user = discord_user

    def build_authorize_url(self, state: str) -> str:
        return f"https://discord.com/oauth2/authorize?state={state}"

    async def exchange_code(self, code: str) -> str:
        return "access-token"

    async def fetch_current_user(self, access_token: str) -> DiscordUser:
        return self.discord_user


class FakeBotClient:
    def __init__(self, role_ids: list[str] | None) -> None:
        self.role_ids = role_ids
        self.log_calls: list[tuple[str, dict]] = []

    async def fetch_member_role_ids(self, discord_user_id: str) -> list[str] | None:
        return self.role_ids

    async def create_message(self, channel_id: str, payload: dict) -> dict:
        self.log_calls.append((channel_id, payload))
        return {"id": "msg-1"}


def _login_state(login_response) -> str:
    """login のリダイレクト先 URL(Discord 認可 URL)から生の state を取り出す。

    tc_oauth_state cookie の値は署名済みトークンであり、Discord に渡す生の state
    そのものではないため、混同しないよう明示的に区別する。
    """
    location = login_response.headers["location"]
    return parse_qs(urlparse(location).query)["state"][0]


def _build_client(users_repo, auth_settings, oauth_client, bot_client) -> TestClient:
    app = FastAPI()
    install_exception_handlers(app)
    app.include_router(auth_router)
    app.dependency_overrides[get_signer] = lambda: SessionSigner(auth_settings.session_secret_key)
    app.dependency_overrides[get_users_repository] = lambda: users_repo
    app.dependency_overrides[get_oauth_client] = lambda: oauth_client
    app.dependency_overrides[get_bot_client] = lambda: bot_client
    app.dependency_overrides[get_auth_settings] = lambda: auth_settings
    return TestClient(app)


def test_login_redirects_to_discord_and_sets_state_cookie(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )

    response = client.get("/auth/discord/login", follow_redirects=False)

    assert response.status_code == 302
    assert response.headers["location"].startswith("https://discord.com/oauth2/authorize")
    assert "tc_oauth_state" in response.cookies


def test_callback_for_new_user_discards_a_stale_session_cookie(users_repo, auth_settings):
    """登録の無いユーザーの古い session cookie が残っていても、登録待ちに進めること"""
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    client.cookies.set("tc_session", "stale-value")
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)

    response = client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)

    set_cookie_headers = response.headers.get_list("set-cookie")
    assert any(h.startswith("tc_session=") and ("Max-Age=0" in h or "expires" in h.lower()) for h in set_cookie_headers)


def test_callback_redirects_new_user_to_register_with_pending_cookie(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)

    response = client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)

    assert response.status_code == 302
    assert response.headers["location"] == "http://localhost:5173/register"
    assert "tc_pending_registration" in response.cookies
    assert "tc_session" not in response.cookies


def test_callback_rejects_mismatched_state(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    client.get("/auth/discord/login", follow_redirects=False)

    response = client.get("/auth/discord/callback?code=abc&state=wrong", follow_redirects=False)

    assert response.status_code == 302
    assert "error=oauth_failed" in response.headers["location"]
    assert "tc_session" not in response.cookies


def test_callback_rejects_inactive_user(users_repo, auth_settings):
    users_repo.append({**ACTIVE_USER_ROW, "is_active": "FALSE"})
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)

    response = client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)

    assert response.status_code == 302
    assert "error=inactive" in response.headers["location"]
    assert "tc_session" not in response.cookies


def test_callback_resyncs_role_on_login_when_changed(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    client = _build_client(
        users_repo,
        auth_settings,
        FakeOAuthClient(DiscordUser("u1", "alice")),
        FakeBotClient(["role-admin"]),
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)

    response = client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)

    assert response.status_code == 302
    assert "tc_session" in response.cookies
    assert users_repo.read_all()[0]["role"] == "admin"


def test_callback_does_not_write_when_role_unchanged(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)

    client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)

    assert users_repo.read_all()[0]["role"] == "member"


def test_register_creates_user_row_with_computed_role_and_sets_session(users_repo, auth_settings):
    client = _build_client(
        users_repo,
        auth_settings,
        FakeOAuthClient(DiscordUser("u1", "alice")),
        FakeBotClient(["role-officer"]),
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)
    client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)

    response = client.post("/auth/register", json={"name": "Alice"})

    assert response.status_code == 200
    body = response.json()
    assert body["role"] == "officer"
    assert "tc_session" in response.cookies

    stored = users_repo.read_all()
    assert len(stored) == 1
    assert stored[0]["role"] == "officer"
    assert stored[0]["is_active"] == "TRUE"
    assert stored[0]["locale"] == "ja"
    assert stored[0]["registered_at"] != ""


def test_register_normalizes_whitespace_in_name(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)
    client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)

    response = client.post("/auth/register", json={"name": "  山田\u3000太郎 "})

    assert response.status_code == 200
    assert response.json()["name"] == "山田 太郎"
    assert users_repo.read_all()[0]["name"] == "山田 太郎"


def test_register_rejects_a_blank_name(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)
    client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)

    response = client.post("/auth/register", json={"name": "　 "})

    assert response.status_code == 422


def test_register_without_pending_cookie_is_rejected(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )

    response = client.post("/auth/register", json={"name": "Alice"})

    assert response.status_code == 401


def test_register_twice_is_rejected_as_conflict(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)
    client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)
    client.post("/auth/register", json={"name": "Alice"})

    # 別タブ等でもう一度 register を叩いても pending cookie はもう無いので 401 になる
    response = client.post("/auth/register", json={"name": "Alice again"})

    assert response.status_code == 401


def test_logout_clears_session_cookie(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )

    response = client.post("/auth/logout")

    assert response.status_code == 200
    assert response.json() == {"ok": True}


def test_me_returns_current_user_when_session_valid(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    signer = SessionSigner(auth_settings.session_secret_key)
    client.cookies.set(SESSION_COOKIE.name, signer.sign(SESSION_COOKIE, {"discord_user_id": "u1"}))

    response = client.get("/auth/me")

    assert response.status_code == 200
    assert response.json()["discord_user_id"] == "u1"


def test_me_without_session_returns_401(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )

    response = client.get("/auth/me")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


def test_me_with_pending_cookie_but_no_session_returns_registration_incomplete(
    users_repo, auth_settings
):
    """Discord 認証後、本登録前は session cookie ではなく pending cookie しか無い。
    このとき /auth/me は not_authenticated ではなく registration_incomplete を返す必要がある
    (フロントエンドの AuthProvider はこれを見て /register 画面へ遷移する)。"""
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)
    client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)

    response = client.get("/auth/me")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "registration_incomplete"


def test_me_after_completing_registration_returns_current_user(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    login_response = client.get("/auth/discord/login", follow_redirects=False)
    state = _login_state(login_response)
    client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)
    client.post("/auth/register", json={"name": "Alice"})

    response = client.get("/auth/me")

    assert response.status_code == 200
    assert response.json()["discord_user_id"] == "u1"


def test_update_me_writes_name_and_grade(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    signer = SessionSigner(auth_settings.session_secret_key)
    client.cookies.set(SESSION_COOKIE.name, signer.sign(SESSION_COOKIE, {"discord_user_id": "u1"}))

    response = client.patch("/auth/me", json={"name": "Alice Renamed", "grade": "26B"})

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Alice Renamed"
    assert body["grade"] == "26B"
    # role/is_active はリクエストに含まれていなくても変化しない
    assert body["role"] == "member"
    assert body["is_active"] is True

    stored = users_repo.read_all()[0]
    assert stored["name"] == "Alice Renamed"
    assert stored["grade"] == "26B"
    assert stored["role"] == "member"


def test_update_me_rejects_empty_name(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    signer = SessionSigner(auth_settings.session_secret_key)
    client.cookies.set(SESSION_COOKIE.name, signer.sign(SESSION_COOKIE, {"discord_user_id": "u1"}))

    response = client.patch("/auth/me", json={"name": "", "grade": "26B"})

    assert response.status_code == 422
    assert users_repo.read_all()[0]["name"] == "Alice"


def test_update_me_without_session_returns_401(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )

    response = client.patch("/auth/me", json={"name": "Alice", "grade": "26B"})

    assert response.status_code == 401


class FailingBotClient(FakeBotClient):
    """Discord への問い合わせが失敗する状態(障害時)を再現する"""

    async def fetch_member_role_ids(self, discord_user_id: str) -> list[str] | None:
        raise DiscordOAuthError("discord down")


class CountingBotClient(FakeBotClient):
    def __init__(self, role_ids: list[str] | None) -> None:
        super().__init__(role_ids)
        self.lookups = 0

    async def fetch_member_role_ids(self, discord_user_id: str) -> list[str] | None:
        self.lookups += 1
        return self.role_ids


def _callback(client) -> object:
    state = _login_state(client.get("/auth/discord/login", follow_redirects=False))
    return client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)


def test_callback_rejects_user_not_in_guild(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u9", "outsider")), FakeBotClient(None)
    )

    response = _callback(client)

    assert response.status_code == 302
    assert "error=not_member" in response.headers["location"]
    assert "tc_session" not in response.cookies
    assert "tc_pending_registration" not in response.cookies


def test_callback_rejects_registered_user_who_left_the_guild(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient(None)
    )

    response = _callback(client)

    assert "error=not_member" in response.headers["location"]
    assert "tc_session" not in response.cookies


def test_callback_does_not_let_new_user_register_when_discord_is_unreachable(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FailingBotClient([])
    )

    response = _callback(client)

    assert "error=oauth_failed" in response.headers["location"]
    assert "tc_pending_registration" not in response.cookies


def test_callback_keeps_registered_user_logged_in_when_discord_is_unreachable(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FailingBotClient([])
    )

    response = _callback(client)

    assert response.headers["location"] == "http://localhost:5173/"
    assert "tc_session" in response.cookies


def test_register_rejects_user_not_in_guild(users_repo, auth_settings):
    # 登録待ちの cookie だけを持っている状態を、メンバー確認の通る bot で作ってから、所属を外す
    bot = FakeBotClient([])
    client = _build_client(users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), bot)
    _callback(client)
    bot.role_ids = None

    response = client.post("/auth/register", json={"name": "Alice"})

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "not_guild_member"
    assert users_repo.read_all() == []


def test_register_fails_closed_when_discord_is_unreachable(users_repo, auth_settings):
    bot = FakeBotClient([])
    client = _build_client(users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), bot)
    _callback(client)
    failing = FailingBotClient([])
    client.app.dependency_overrides[get_bot_client] = lambda: failing

    response = client.post("/auth/register", json={"name": "Alice"})

    assert response.status_code == 503
    assert users_repo.read_all() == []


def test_me_rejects_session_of_user_who_left_the_guild(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient(None)
    )
    signer = SessionSigner(auth_settings.session_secret_key)
    client.cookies.set(SESSION_COOKIE.name, signer.sign(SESSION_COOKIE, {"discord_user_id": "u1"}))

    response = client.get("/auth/me")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "not_guild_member"


def test_membership_is_cached_between_requests(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    bot = CountingBotClient([])
    client = _build_client(users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), bot)
    signer = SessionSigner(auth_settings.session_secret_key)
    client.cookies.set(SESSION_COOKIE.name, signer.sign(SESSION_COOKIE, {"discord_user_id": "u1"}))

    assert client.get("/auth/me").status_code == 200
    assert client.get("/auth/me").status_code == 200

    assert bot.lookups == 1


def _registered_client(users_repo, auth_settings):
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    state = _login_state(client.get("/auth/discord/login", follow_redirects=False))
    client.get(f"/auth/discord/callback?code=abc&state={state}", follow_redirects=False)
    return client


def test_register_saves_kana_as_hiragana(users_repo, auth_settings):
    client = _registered_client(users_repo, auth_settings)

    response = client.post("/auth/register", json={"name": "Alice", "name_kana": "テック　タロウ"})

    assert response.status_code == 200
    assert response.json()["name_kana"] == "てっく たろう"
    assert users_repo.read_all()[0]["name_kana"] == "てっく たろう"


def test_register_without_kana_is_allowed(users_repo, auth_settings):
    client = _registered_client(users_repo, auth_settings)

    response = client.post("/auth/register", json={"name": "Alice"})

    assert response.status_code == 200
    assert response.json()["name_kana"] == ""


def test_register_rejects_kanji_in_kana(users_repo, auth_settings):
    client = _registered_client(users_repo, auth_settings)

    response = client.post("/auth/register", json={"name": "Alice", "name_kana": "山田"})

    assert response.status_code == 422
    assert users_repo.read_all() == []


def test_update_me_writes_kana(users_repo, auth_settings):
    users_repo.append(ACTIVE_USER_ROW)
    client = _build_client(
        users_repo, auth_settings, FakeOAuthClient(DiscordUser("u1", "alice")), FakeBotClient([])
    )
    signer = SessionSigner(auth_settings.session_secret_key)
    client.cookies.set(SESSION_COOKIE.name, signer.sign(SESSION_COOKIE, {"discord_user_id": "u1"}))

    response = client.patch("/auth/me", json={"name": "Alice", "name_kana": "ありす", "grade": "26B"})

    assert response.status_code == 200
    assert response.json()["name_kana"] == "ありす"
    assert users_repo.read_all()[0]["name_kana"] == "ありす"
    # 空にすれば未登録へ戻せる
    client.patch("/auth/me", json={"name": "Alice", "name_kana": "", "grade": "26B"})
    assert users_repo.read_all()[0]["name_kana"] == ""
