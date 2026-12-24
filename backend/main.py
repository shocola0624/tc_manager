from __future__ import annotations

from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from auth.config import AuthSettings
from auth.discord_client import DiscordBotClient, DiscordOAuthClient
from auth.router import router as auth_router
from auth.session import SessionSigner
from db.adapters import (
    ActivitiesDbRepository,
    AssignmentsDbRepository,
    BudgetItemsDbRepository,
    UsersDbRepository,
)
from db.config import DbSettings
from db.connection import Database
from db.repository import DbRepository
from discord_bot.router import router as discord_interactions_router
from errors import install_exception_handlers
from routers.activities import router as activities_router
from routers.assignments import router as assignments_router
from routers.attendance import router as attendance_router
from routers.attendance_checks import router as attendance_checks_router
from routers.budget_items import router as budget_items_router
from routers.items import router as items_router
from routers.shopping_presets import router as shopping_presets_router
from routers.task_presets import router as task_presets_router
from routers.tasks import router as tasks_router
from routers.users import router as users_router


def _settings_problem(exc: ValidationError) -> str:
    """設定の読み込み失敗を、足りない/不正な環境変数の名前にして返す(値は出さない)。"""
    missing, invalid = [], []
    for err in exc.errors():
        name = str(err["loc"][0]).upper() if err["loc"] else "(不明)"
        (missing if err["type"] == "missing" else invalid).append(name)
    parts = []
    if missing:
        parts.append("設定されていません: " + ", ".join(missing))
    if invalid:
        parts.append("値が不正です: " + ", ".join(invalid))
    return " / ".join(parts)


def create_app() -> FastAPI:
    # 設定が足りなくてもアプリは落とさず、全リクエストに「何が足りないか」を返す
    # (Vercel の汎用エラー画面ではなく、画面にエラー内容を出すため)。
    problems: list[str] = []
    auth_settings = db_settings = None
    try:
        auth_settings = AuthSettings()
    except ValidationError as exc:
        problems.append(_settings_problem(exc))
    try:
        db_settings = DbSettings()
    except ValidationError as exc:
        problems.append(_settings_problem(exc))
    startup_error = (
        {"code": "server_misconfigured", "detail": " / ".join(problems)} if problems else None
    )
    if startup_error and db_settings is None and len(problems) == 1:
        startup_error["code"] = "database_not_configured"

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if startup_error:
            yield
            return
        async with httpx.AsyncClient(timeout=10.0) as http_client:
            app.state.auth_settings = auth_settings
            app.state.http_client = http_client
            app.state.signer = SessionSigner(auth_settings.session_secret_key)
            app.state.oauth_client = DiscordOAuthClient(auth_settings, http_client)
            app.state.bot_client = DiscordBotClient(auth_settings, http_client)

            db = Database(db_settings.database_url)
            app.state.users_repo = UsersDbRepository(db)
            app.state.items_repo = DbRepository(db, "items")
            app.state.activities_repo = ActivitiesDbRepository(db)
            app.state.attendance_repo = DbRepository(db, "rsvps")
            app.state.assignments_repo = AssignmentsDbRepository(db)
            app.state.attendance_checks_repo = DbRepository(db, "attendance_checks")
            app.state.budget_items_repo = BudgetItemsDbRepository(db)
            app.state.shopping_presets_repo = DbRepository(db, "shopping_presets")
            app.state.task_presets_repo = DbRepository(db, "task_presets")
            app.state.tasks_repo = DbRepository(db, "tasks")
            app.state.task_assignees_repo = DbRepository(db, "task_assignees")

            yield

    app = FastAPI(title="Techspresso for Students API", lifespan=lifespan)

    if startup_error:

        @app.middleware("http")
        async def _report_startup_error(request: Request, call_next):
            if request.method == "OPTIONS":
                return await call_next(request)
            return JSONResponse(status_code=503, content={"error": startup_error})

    if auth_settings is not None:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=[auth_settings.frontend_base_url],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    else:
        # 設定が読めない間だけ。エラー内容を別オリジンの画面(開発時)から読めるようにする
        app.add_middleware(
            CORSMiddleware,
            allow_origin_regex=".*",
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    install_exception_handlers(app)
    app.include_router(auth_router)
    app.include_router(discord_interactions_router)
    app.include_router(users_router)
    app.include_router(items_router)
    app.include_router(activities_router)
    app.include_router(attendance_router)
    app.include_router(attendance_checks_router)
    app.include_router(assignments_router)
    app.include_router(budget_items_router)
    app.include_router(shopping_presets_router)
    app.include_router(task_presets_router)
    app.include_router(tasks_router)
    return app


app = create_app()
