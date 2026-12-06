from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from ._coerce import parse_bool_default_true, parse_int_default_one


class ShoppingPreset(BaseModel):
    """買い物の定番(水・コップなど、毎回買う物の名前と1つあたりの値段)。"""

    model_config = ConfigDict(str_strip_whitespace=True)

    preset_id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    unit_price_jpy: int = Field(ge=0)
    # 追加するときの標準の個数(「水は6本」など)。空欄は 1。
    default_quantity: Annotated[int, BeforeValidator(parse_int_default_one), Field(ge=1)] = 1
    is_active: Annotated[bool, BeforeValidator(parse_bool_default_true)] = True
