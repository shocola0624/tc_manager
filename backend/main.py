from __future__ import annotations

from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from auth.config import AuthSettings
from auth.discord_client import DiscordBotClient, DiscordOAuthClient
from auth.router import router as auth_router
from auth.session import SessionSigner
from discord_bot.router import router as discord_interactions_router
from errors import install_exception_handlers
from routers.activities import router as activities_router
from routers.assignments import router as assignments_router
from routers.attendance import router as attendance_router
from routers.budget_items import router as budget_items_router
from routers.shopping_presets import router as shopping_presets_router
from routers.task_presets import router as task_presets_router
from routers.items import router as items_router
from routers.tasks import router as tasks_router
from routers.users import router as users_router
from db.adapters import (
    ActivitiesDbRepository,
    AssignmentsDbRepository,
    BudgetItemsDbRepository,
    UsersDbRepository,
)
from db.config import DbSettings
from db.connection import Database
from db.repository import DbRepository
from sheets.client import SheetsClient
from sheets.config import Settings as SheetsSettings
from sheets.repository import AppendOnlyRepository, SheetRepository


def create_app() -> FastAPI:
    auth_settings = AuthSettings()
    db_settings = DbSettings()
    # DB を使うときは Sheets の設定(スプレッドシート ID・鍵)を要求しない
    sheets_settings = None if db_settings.database_url else SheetsSettings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with httpx.AsyncClient(timeout=10.0) as http_client:
            app.state.auth_settings = auth_settings
            app.state.http_client = http_client
            app.state.signer = SessionSigner(auth_settings.session_secret_key)
            app.state.oauth_client = DiscordOAuthClient(auth_settings, http_client)
            app.state.bot_client = DiscordBotClient(auth_settings, http_client)

            if db_settings.database_url:
                db = Database(db_settings.database_url)
                app.state.sheets_client = None
                app.state.users_repo = UsersDbRepository(db)
                app.state.items_repo = DbRepository(db, "items")
                app.state.activities_repo = ActivitiesDbRepository(db)
                app.state.attendance_repo = DbRepository(db, "rsvps")
                app.state.assignments_repo = AssignmentsDbRepository(db)
                app.state.budget_items_repo = BudgetItemsDbRepository(db)
                app.state.shopping_presets_repo = DbRepository(db, "shopping_presets")
                app.state.task_presets_repo = DbRepository(db, "task_presets")
                app.state.tasks_repo = DbRepository(db, "tasks")
                app.state.task_assignees_repo = DbRepository(db, "task_assignees")
            else:
                sheets_client = SheetsClient.from_settings(sheets_settings)
                app.state.sheets_client = sheets_client
                app.state.users_repo = SheetRepository(sheets_client, "users")
                app.state.items_repo = SheetRepository(sheets_client, "items")
                app.state.activities_repo = SheetRepository(sheets_client, "activities")
                app.state.attendance_repo = SheetRepository(sheets_client, "attendance")
                app.state.assignments_repo = AppendOnlyRepository(sheets_client, "assignments")
                app.state.budget_items_repo = SheetRepository(sheets_client, "budget_items")
                app.state.shopping_presets_repo = SheetRepository(sheets_client, "shopping_presets")
                app.state.task_presets_repo = SheetRepository(sheets_client, "task_presets")
                app.state.tasks_repo = SheetRepository(sheets_client, "tasks")
                app.state.task_assignees_repo = SheetRepository(sheets_client, "task_assignees")

            yield

    app = FastAPI(title="Techspresso for Students API", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[auth_settings.frontend_base_url],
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
    app.include_router(assignments_router)
    app.include_router(budget_items_router)
    app.include_router(shopping_presets_router)
    app.include_router(task_presets_router)
    app.include_router(tasks_router)
    return app


app = create_app()
