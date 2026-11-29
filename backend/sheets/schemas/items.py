from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from ._coerce import parse_bool_default_true, parse_int_default_one
from .common import Category, Storage


class Item(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    item_id: str = Field(min_length=1)
    owner_id: str = Field(min_length=1)  # discord_user_id または CIRCLE_OWNER_ID
    name: str = Field(min_length=1)
    maker: str = ""
    category: Category
    storage: Storage
    note: str = ""
    # 同一品(同じ所有者・品名・メーカー・カテゴリー・保管場所)の個数。空欄は 1。
    quantity: Annotated[int, BeforeValidator(parse_int_default_one), Field(ge=1)] = 1
    # 論理削除フラグ。物理削除すると assignments の追記ログが参照する item_id が
    # 解決不能になるため、削除は is_active=FALSE への更新として扱う。
    is_active: Annotated[bool, BeforeValidator(parse_bool_default_true)] = True
