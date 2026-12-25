from sheets.schemas import CIRCLE_OWNER_ID, Item, Role, User


def can_edit_item(item: Item, user: User) -> bool:
    """編集・削除の許可判定(CLAUDE.md §6 権限)。

    - 自分の持ち物: 本人
    - 他人の持ち物: admin のみ
    - サークル所有物: 全員(2026-12-24 オーナー)
    """
    if item.owner_id in (user.discord_user_id, CIRCLE_OWNER_ID):
        return True
    return user.role == Role.ADMIN


def can_set_owner(owner_id: str, user: User) -> bool:
    """登録時に指定できる owner_id かどうか。

    自分自身と CIRCLE は誰でも指定できる。
    他人の discord_user_id を指定すること(代理登録)はフェーズ4のスコープ外として許可しない。
    """
    return owner_id in (user.discord_user_id, CIRCLE_OWNER_ID)
