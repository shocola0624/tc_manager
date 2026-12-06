from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from ._coerce import empty_str_to_none, parse_bool_default_false, parse_bool_default_true, parse_int_default_one


class BudgetItem(BaseModel):
    """活動の買い物(=予算)。1 行を「買う物」として、予算と買い物リストを兼ねる。

    amount_jpy は常に「その行の合計金額」。単価と個数が分かる行は amount_jpy = unit_price_jpy ×
    quantity をアプリが書く(予算の合計は amount_jpy の合算のまま変わらない)。後から足した列
    (quantity / unit_price_jpy / purchased / assignee_id)は、空欄でも既存行が不正にならない。
    """

    model_config = ConfigDict(str_strip_whitespace=True)

    budget_item_id: str = Field(min_length=1)
    activity_id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    amount_jpy: int
    # 論理削除フラグ。items と同じ方針(空欄は TRUE として扱う)。
    is_active: Annotated[bool, BeforeValidator(parse_bool_default_true)] = True
    quantity: Annotated[int, BeforeValidator(parse_int_default_one), Field(ge=1)] = 1
    unit_price_jpy: Annotated[int | None, BeforeValidator(empty_str_to_none)] = None
    purchased: Annotated[bool, BeforeValidator(parse_bool_default_false)] = False
    # 買い出しの担当者(discord_user_id)。未定は空。
    assignee_id: str = ""
