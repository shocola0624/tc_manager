from __future__ import annotations

import secrets

from fastapi import Depends

from auth.config import AuthSettings
from auth.dependencies import get_auth_settings, get_bot_client, get_current_user, require_role
from auth.discord_client import DiscordBotClient
from discord_bot.write_log import log_write
from errors import AppError
from repositories import get_shopping_presets_repository
from sheets.parsing import parse_records
from sheets.repository import SheetRepository
from sheets.schemas import Role, ShoppingPreset, User

from ._common import make_list_router
from .budget_items_schemas import ShoppingPresetRequest

# 買い物の定番(毎回買う物の名前と1つあたりの値段)。追加・編集・削除は会計(役員・管理者)のみ。
router = make_list_router(
    prefix="/api/shopping-presets",
    tags=["shopping-presets"],
    model=ShoppingPreset,
    get_repository=get_shopping_presets_repository,
)

_can_manage = require_role(Role.ADMIN, Role.OFFICER)


def _find_or_404(repo: SheetRepository, preset_id: str) -> ShoppingPreset:
    for preset in parse_records(repo.read_all(), ShoppingPreset).valid:
        if preset.preset_id == preset_id:
            return preset
    raise AppError(404, "shopping_preset_not_found", "shopping preset not found")


@router.post("", response_model=ShoppingPreset, dependencies=[Depends(_can_manage)])
async def create_preset(
    payload: ShoppingPresetRequest,
    user: User = Depends(get_current_user),
    repo: SheetRepository = Depends(get_shopping_presets_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> ShoppingPreset:
    preset = ShoppingPreset(
        preset_id=f"shop_{secrets.token_hex(6)}",
        label=payload.label,
        unit_price_jpy=payload.unit_price_jpy,
        default_quantity=payload.default_quantity,
    )
    record = {
        "preset_id": preset.preset_id,
        "label": preset.label,
        "unit_price_jpy": str(preset.unit_price_jpy),
        "default_quantity": str(preset.default_quantity),
        "is_active": "TRUE",
    }
    await log_write(
        lambda: repo.append(record),
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="shopping_presets",
        operation="append",
        record=record,
    )
    return preset


@router.put("/{preset_id}", response_model=ShoppingPreset, dependencies=[Depends(_can_manage)])
async def update_preset(
    preset_id: str,
    payload: ShoppingPresetRequest,
    user: User = Depends(get_current_user),
    repo: SheetRepository = Depends(get_shopping_presets_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> ShoppingPreset:
    preset = _find_or_404(repo, preset_id)
    changes = {
        "label": payload.label,
        "unit_price_jpy": str(payload.unit_price_jpy),
        "default_quantity": str(payload.default_quantity),
    }
    await log_write(
        lambda: repo.update_by_key("preset_id", preset_id, changes),
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="shopping_presets",
        operation="update",
        record={"preset_id": preset_id, **changes},
    )
    return preset.model_copy(
        update={
            "label": payload.label,
            "unit_price_jpy": payload.unit_price_jpy,
            "default_quantity": payload.default_quantity,
        }
    )


@router.delete("/{preset_id}", response_model=ShoppingPreset, dependencies=[Depends(_can_manage)])
async def delete_preset(
    preset_id: str,
    user: User = Depends(get_current_user),
    repo: SheetRepository = Depends(get_shopping_presets_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> ShoppingPreset:
    preset = _find_or_404(repo, preset_id)
    await log_write(
        lambda: repo.update_by_key("preset_id", preset_id, {"is_active": "FALSE"}),
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="shopping_presets",
        operation="update(soft delete)",
        record={"preset_id": preset_id, "is_active": "FALSE"},
    )
    return preset.model_copy(update={"is_active": False})
