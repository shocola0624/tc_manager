from fastapi import Depends
from pydantic import BaseModel

from auth.dependencies import require_role
from errors import AppError
from repositories import get_users_repository
from sheets.parsing import parse_records
from sheets.repository import SheetRepository
from sheets.schemas import Role, User

from ._common import make_list_router

router = make_list_router(
    prefix="/api/users", tags=["users"], model=User, get_repository=get_users_repository
)


class UserActiveRequest(BaseModel):
    is_active: bool


@router.patch("/{discord_user_id}/active", response_model=User)
async def set_user_active(
    discord_user_id: str,
    payload: UserActiveRequest,
    actor: User = Depends(require_role(Role.ADMIN)),
    users_repo: SheetRepository = Depends(get_users_repository),
) -> User:
    """退会(is_active=false)と復帰。幹部(admin)だけ(2026-12-24 オーナー)。

    退会した人は次のアクセスから使えなくなる。履歴は audit_log に残る。
    自分自身は退会できない(幹部がいなくなる事故を防ぐ)。
    """
    if discord_user_id == actor.discord_user_id and not payload.is_active:
        raise AppError(400, "cannot_deactivate_self", "cannot deactivate yourself")
    users = {u.discord_user_id: u for u in parse_records(users_repo.read_all(), User).valid}
    target = users.get(discord_user_id)
    if target is None:
        raise AppError(404, "user_not_found", "user not found")
    users_repo.update_by_key(
        "discord_user_id", discord_user_id, {"is_active": "TRUE" if payload.is_active else "FALSE"}
    )
    return target.model_copy(update={"is_active": payload.is_active})
