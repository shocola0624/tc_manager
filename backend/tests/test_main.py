from __future__ import annotations

import importlib

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def app_module(monkeypatch):
    env = {
        # 起動時には接続しない(最初のリクエストで接続する)ので、ダミーの URL でよい
        "DATABASE_URL": "postgresql://user:pass@localhost:5/dummy",
        "DISCORD_CLIENT_ID": "dummy-client",
        "DISCORD_CLIENT_SECRET": "dummy-secret",
        "DISCORD_REDIRECT_URI": "http://localhost:8000/auth/discord/callback",
        "DISCORD_BOT_TOKEN": "dummy-bot-token",
        "DISCORD_GUILD_ID": "dummy-guild",
        "DISCORD_ADMIN_ROLE_ID": "dummy-admin-role",
        "DISCORD_OFFICER_ROLE_ID": "dummy-officer-role",
        "DISCORD_PUBLIC_KEY": "ab" * 32,
        "DISCORD_ANNOUNCE_CHANNEL_ID": "dummy-channel",
        "DISCORD_CONFIRM_ANNOUNCE_CHANNEL_ID": "dummy-confirm-channel",
        "DISCORD_LOG_CHANNEL_ID": "dummy-log-channel",
        "SESSION_SECRET_KEY": "dummy-session-secret",
        "FRONTEND_BASE_URL": "http://localhost:5173",
        "COOKIE_SECURE": "false",
    }
    for key, value in env.items():
        monkeypatch.setenv(key, value)

    import main as main_module

    importlib.reload(main_module)
    return main_module


def test_app_boots_and_registers_all_routers(app_module):
    with TestClient(app_module.app) as client:
        response = client.get("/openapi.json")
        paths = response.json()["paths"]

    for path in (
        "/auth/discord/login",
        "/auth/discord/callback",
        "/auth/register",
        "/auth/logout",
        "/auth/me",
        "/discord/interactions",
        "/api/users",
        "/api/items",
        "/api/activities",
        "/api/attendance",
        "/api/assignments",
    ):
        assert path in paths


def test_login_redirects_with_identify_scope_only(app_module):
    with TestClient(app_module.app) as client:
        response = client.get("/auth/discord/login", follow_redirects=False)

    assert response.status_code == 302
    location = response.headers["location"]
    assert location.startswith("https://discord.com/oauth2/authorize")
    assert "scope=identify" in location
    assert "client_secret" not in location


def test_protected_endpoints_require_authentication(app_module):
    with TestClient(app_module.app) as client:
        response = client.get("/api/items")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


def test_every_api_route_requires_login(app_module):
    """/api/ 配下の全ルートが get_current_user を要求することの監査。

    認証の付け忘れは、サーバーに入っていない人にもデータが見える事故になる
    (assignments の一覧2本が無認証だったのを、このテストで防ぐ)。
    """
    from fastapi.routing import APIRoute

    from auth.dependencies import get_current_user

    def depends_on(dependant, target) -> bool:
        if dependant.call is target:
            return True
        return any(depends_on(sub, target) for sub in dependant.dependencies)

    unprotected = [
        f"{sorted(route.methods)} {route.path}"
        for route in app_module.app.routes
        if isinstance(route, APIRoute)
        and route.path.startswith("/api/")
        and not depends_on(route.dependant, get_current_user)
    ]
    assert unprotected == []


def _boot(app_module):
    importlib.reload(app_module)
    return TestClient(app_module.app)


def test_missing_database_url_shows_what_is_missing_instead_of_crashing(app_module, monkeypatch):
    """設定が足りなくてもアプリは起動し、画面に出せる形で原因を返す(Vercel の汎用エラーにしない)。"""
    monkeypatch.delenv("DATABASE_URL")
    with _boot(app_module) as client:
        for path in ("/auth/me", "/api/users", "/auth/discord/login"):
            r = client.get(path)
            assert r.status_code == 503, path
            assert r.json()["error"] == {
                "code": "database_not_configured",
                "detail": "設定されていません: DATABASE_URL",
            }


def test_several_missing_settings_are_listed_without_values(app_module, monkeypatch):
    monkeypatch.delenv("DATABASE_URL")
    monkeypatch.delenv("DISCORD_CLIENT_SECRET")
    with _boot(app_module) as client:
        error = client.get("/auth/me").json()["error"]
    assert error["code"] == "server_misconfigured"
    assert "DATABASE_URL" in error["detail"] and "DISCORD_CLIENT_SECRET" in error["detail"]
    assert "dummy" not in error["detail"]  # 他の設定の値は出さない


def test_database_connection_failure_is_reported_with_its_reason(app_module, monkeypatch):
    """DB に繋がらないときは 500 ではなく 503 と原因を返す。接続 URL やパスワードは伏せる。"""
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:secretpw@127.0.0.1:1/dummy?connect_timeout=2")
    with _boot(app_module) as client:
        # 認証の前に DB へ触る経路を使う: 未ログインの /api/users は 401 になるため、
        # users の取得を直接呼ぶ代わりに、アプリの例外ハンドラへ OperationalError を流す
        import psycopg

        @client.app.get("/_boom")
        async def boom():
            raise psycopg.OperationalError("connection failed: postgresql://user:secretpw@host/db password=secretpw")

        r = client.get("/_boom")
    assert r.status_code == 503
    body = r.json()["error"]
    assert body["code"] == "database_unavailable"
    assert "secretpw" not in body["detail"] and "postgresql://" not in body["detail"]
