from __future__ import annotations

import secrets

from fastapi import Depends

from auth.config import AuthSettings
from auth.dependencies import get_auth_settings, get_bot_client, get_current_user, require_role
from auth.discord_client import DiscordBotClient
from discord_bot.write_log import log_write
from errors import AppError
from repositories import get_task_presets_repository
from sheets.parsing import parse_records
from sheets.repository import SheetRepository
from sheets.schemas import Role, TaskPreset, User

from ._common import make_list_router
from .budget_items_schemas import TaskPresetRequest

# タスクの定番(毎回同じ準備タスク)。追加・編集・削除は会計(役員・管理者)のみ。
router = make_list_router(
    prefix="/api/task-presets",
    tags=["task-presets"],
    model=TaskPreset,
    get_repository=get_task_presets_repository,
)

_can_manage = require_role(Role.ADMIN, Role.OFFICER)


def _find_or_404(repo: SheetRepository, preset_id: str) -> TaskPreset:
    for preset in parse_records(repo.read_all(), TaskPreset).valid:
        if preset.preset_id == preset_id:
            return preset
    raise AppError(404, "task_preset_not_found", "task preset not found")


@router.post("", response_model=TaskPreset, dependencies=[Depends(_can_manage)])
async def create_preset(
    payload: TaskPresetRequest,
    user: User = Depends(get_current_user),
    repo: SheetRepository = Depends(get_task_presets_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> TaskPreset:
    preset = TaskPreset(
        preset_id=f"taskp_{secrets.token_hex(6)}",
        title=payload.title,
        due_offset_days=payload.due_offset_days,
        due_time=payload.due_time,
        assignee_id=payload.assignee_id,
    )
    record = {
        "preset_id": preset.preset_id,
        "title": preset.title,
        "due_offset_days": "" if preset.due_offset_days is None else str(preset.due_offset_days),
        "due_time": preset.due_time,
        "assignee_id": preset.assignee_id,
        "is_active": "TRUE",
    }
    await log_write(
        lambda: repo.append(record),
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="task_presets",
        operation="append",
        record=record,
    )
    return preset


@router.put("/{preset_id}", response_model=TaskPreset, dependencies=[Depends(_can_manage)])
async def update_preset(
    preset_id: str,
    payload: TaskPresetRequest,
    user: User = Depends(get_current_user),
    repo: SheetRepository = Depends(get_task_presets_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> TaskPreset:
    preset = _find_or_404(repo, preset_id)
    changes = {
        "title": payload.title,
        "due_offset_days": "" if payload.due_offset_days is None else str(payload.due_offset_days),
        "due_time": payload.due_time,
        "assignee_id": payload.assignee_id,
    }
    await log_write(
        lambda: repo.update_by_key("preset_id", preset_id, changes),
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="task_presets",
        operation="update",
        record={"preset_id": preset_id, **changes},
    )
    return preset.model_copy(
        update={
            "title": payload.title,
            "due_offset_days": payload.due_offset_days,
            "due_time": payload.due_time,
            "assignee_id": payload.assignee_id,
        }
    )


@router.delete("/{preset_id}", response_model=TaskPreset, dependencies=[Depends(_can_manage)])
async def delete_preset(
    preset_id: str,
    user: User = Depends(get_current_user),
    repo: SheetRepository = Depends(get_task_presets_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> TaskPreset:
    preset = _find_or_404(repo, preset_id)
    await log_write(
        lambda: repo.update_by_key("preset_id", preset_id, {"is_active": "FALSE"}),
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="task_presets",
        operation="update(soft delete)",
        record={"preset_id": preset_id, "is_active": "FALSE"},
    )
    return preset.model_copy(update={"is_active": False})
