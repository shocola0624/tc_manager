from __future__ import annotations

import secrets

from fastapi import Depends

from auth.config import AuthSettings
from auth.dependencies import get_auth_settings, get_bot_client, get_current_user
from auth.discord_client import DiscordBotClient
from discord_bot.write_log import log_write
from errors import AppError
from repositories import get_items_repository
from sheets.item_grouping import group_key
from sheets.parsing import parse_records
from sheets.repository import SheetRepository
from sheets.schemas import Item, Storage, User

from ._common import make_list_router
from .items_permissions import can_edit_item, can_set_owner
from .items_schemas import ItemBulkCreateRequest, ItemCreateRequest, ItemUpdateRequest

router = make_list_router(
    prefix="/api/items", tags=["items"], model=Item, get_repository=get_items_repository
)


def _generate_item_id() -> str:
    return f"item_{secrets.token_hex(6)}"


def _find_item_or_404(items_repo: SheetRepository, item_id: str) -> Item:
    result = parse_records(items_repo.read_all(), Item)
    for item in result.valid:
        if item.item_id == item_id:
            return item
    raise AppError(404, "item_not_found", "item not found")


@router.post("", response_model=Item)
async def create_item(
    payload: ItemCreateRequest,
    user: User = Depends(get_current_user),
    items_repo: SheetRepository = Depends(get_items_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> Item:
    owner_id = payload.owner_id or user.discord_user_id
    if not can_set_owner(owner_id, user):
        raise AppError(403, "owner_not_allowed", "cannot set this owner_id")

    item = Item(
        item_id=_generate_item_id(),
        owner_id=owner_id,
        name=payload.name,
        maker=payload.maker,
        category=payload.category,
        storage=payload.storage,
        note=payload.note,
        quantity=payload.quantity,
        is_active=True,
    )
    record = {
        "item_id": item.item_id,
        "owner_id": item.owner_id,
        "name": item.name,
        "maker": item.maker,
        "category": item.category.value,
        "storage": item.storage.value,
        "note": item.note,
        "quantity": str(item.quantity),
        "is_active": "TRUE",
    }
    await log_write(
        lambda: items_repo.append(record),
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="items",
        operation="append",
        record=record,
    )
    return item


@router.post("/bulk", response_model=list[Item])
async def create_items_bulk(
    payload: ItemBulkCreateRequest,
    user: User = Depends(get_current_user),
    items_repo: SheetRepository = Depends(get_items_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> list[Item]:
    """複数の持ち物をまとめて登録する(品目カタログからの複数選択)。

    同じ所有者・同じ(品名, メーカー, カテゴリー)・同じ保管場所の有効な行が既にあれば、
    新しい行は作らずその行の quantity に加算する。リクエスト内の重複も合算する。
    items は人が直接編集する前提のシートで追記専用ログではないため、この加算は
    read-modify-write を許容する(assignments には適用しない。CLAUDE.md §4)。
    """
    owner_id = payload.owner_id or user.discord_user_id
    if not can_set_owner(owner_id, user):
        raise AppError(403, "owner_not_allowed", "cannot set this owner_id")

    existing_by_key: dict[tuple[tuple[str, str, str], Storage], Item] = {}
    for existing in parse_records(items_repo.read_all(), Item).valid:
        if existing.is_active and existing.owner_id == owner_id:
            existing_by_key.setdefault(
                (group_key(existing.name, existing.maker, existing.category), existing.storage), existing
            )

    # リクエスト内の重複を合算(最初の入力の名称・備考を採用)
    wanted: dict[tuple[tuple[str, str, str], Storage], Item] = {}
    for entry in payload.items:
        key = (group_key(entry.name, entry.maker, entry.category), entry.storage)
        if key in wanted:
            wanted[key] = wanted[key].model_copy(update={"quantity": wanted[key].quantity + entry.quantity})
        else:
            wanted[key] = Item(
                item_id=_generate_item_id(),  # 既存行へ加算する場合は使われない
                owner_id=owner_id,
                name=entry.name,
                maker=entry.maker,
                category=entry.category,
                storage=entry.storage,
                note=entry.note,
                quantity=entry.quantity,
            )

    results: list[Item] = []
    merges: list[Item] = []
    creates: list[Item] = []
    for key, wanted_item in wanted.items():
        base = existing_by_key.get(key)
        if base is not None:
            merged = base.model_copy(update={"quantity": base.quantity + wanted_item.quantity})
            merges.append(merged)
            results.append(merged)
        else:
            creates.append(wanted_item)
            results.append(wanted_item)

    def _write() -> None:
        # 新規行は 1 回の append でまとめて書く。加算は対象行のみを更新する。
        items_repo.append_many([_item_record(item) for item in creates])
        for merged in merges:
            items_repo.update_by_key("item_id", merged.item_id, {"quantity": str(merged.quantity)})

    await log_write(
        _write,
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="items",
        operation="append(bulk)",
        record={
            "owner_id": owner_id,
            "created": ", ".join(f"{i.name}×{i.quantity}" for i in creates) or "-",
            "merged": ", ".join(f"{i.name}→{i.quantity}" for i in merges) or "-",
        },
    )
    return results


def _item_record(item: Item) -> dict[str, str]:
    return {
        "item_id": item.item_id,
        "owner_id": item.owner_id,
        "name": item.name,
        "maker": item.maker,
        "category": item.category.value,
        "storage": item.storage.value,
        "note": item.note,
        "quantity": str(item.quantity),
        "is_active": "TRUE" if item.is_active else "FALSE",
    }


@router.patch("/{item_id}", response_model=Item)
async def update_item(
    item_id: str,
    payload: ItemUpdateRequest,
    user: User = Depends(get_current_user),
    items_repo: SheetRepository = Depends(get_items_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> Item:
    item = _find_item_or_404(items_repo, item_id)
    if not can_edit_item(item, user):
        raise AppError(403, "forbidden_item_edit", "cannot edit this item")

    updates = payload.model_dump(exclude_unset=True)
    updated = item.model_copy(update=updates)

    record = {
        "name": updated.name,
        "maker": updated.maker,
        "category": updated.category.value,
        "storage": updated.storage.value,
        "note": updated.note,
        "quantity": str(updated.quantity),
    }
    await log_write(
        lambda: items_repo.update_by_key("item_id", item_id, record),
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="items",
        operation="update",
        record={"item_id": item_id, **record},
    )
    return updated


@router.delete("/{item_id}", response_model=Item)
async def delete_item(
    item_id: str,
    user: User = Depends(get_current_user),
    items_repo: SheetRepository = Depends(get_items_repository),
    bot_client: DiscordBotClient = Depends(get_bot_client),
    settings: AuthSettings = Depends(get_auth_settings),
) -> Item:
    item = _find_item_or_404(items_repo, item_id)
    if not can_edit_item(item, user):
        raise AppError(403, "forbidden_item_edit", "cannot edit this item")

    await log_write(
        lambda: items_repo.update_by_key("item_id", item_id, {"is_active": "FALSE"}),
        bot_client=bot_client,
        channel_id=settings.discord_log_channel_id,
        actor_name=user.name,
        actor_id=user.discord_user_id,
        sheet_name="items",
        operation="update(soft delete)",
        record={"item_id": item_id, "is_active": "FALSE"},
    )
    return item.model_copy(update={"is_active": False})
