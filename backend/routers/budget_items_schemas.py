from pydantic import BaseModel, Field, model_validator


class BudgetItemCreateRequest(BaseModel):
    """買い物(予算)の追加。単価+個数で送ると合計金額はサーバーが計算する。
    単価がない場合は amount_jpy(合計)が必須。"""

    activity_id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    amount_jpy: int | None = Field(default=None, ge=0)
    unit_price_jpy: int | None = Field(default=None, ge=0)
    quantity: int = Field(default=1, ge=1)
    assignee_id: str = ""
    # すでに買った物を記録するとき true(予算には入り、買い物リストでは「買った」状態になる)
    purchased: bool = False

    @model_validator(mode="after")
    def _need_price(self) -> "BudgetItemCreateRequest":
        if self.unit_price_jpy is None and self.amount_jpy is None:
            raise ValueError("unit_price_jpy or amount_jpy is required")
        return self


class BudgetItemUpdateRequest(BaseModel):
    """買った/買っていない・担当者・個数の更新(部員なら誰でも)。"""

    purchased: bool | None = None
    assignee_id: str | None = None
    quantity: int | None = Field(default=None, ge=1)


class ShoppingPresetRequest(BaseModel):
    label: str = Field(min_length=1)
    unit_price_jpy: int = Field(ge=0)
    default_quantity: int = Field(default=1, ge=1)


class TaskPresetRequest(BaseModel):
    title: str = Field(min_length=1)
    # None は期限なし
    due_offset_days: int | None = None
    due_time: str = Field(default="", pattern=r"^(\d{2}:\d{2})?$")
    assignee_id: str = ""
