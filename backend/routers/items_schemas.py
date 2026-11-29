from pydantic import BaseModel, Field

from sheets.schemas import Category, Storage


class ItemCreateRequest(BaseModel):
    name: str = Field(min_length=1)
    maker: str = ""
    category: Category
    storage: Storage
    note: str = ""
    quantity: int = Field(default=1, ge=1)
    owner_id: str | None = None  # 省略時はログインユーザー自身


class ItemUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1)
    maker: str | None = None
    category: Category | None = None
    storage: Storage | None = None
    note: str | None = None
    quantity: int | None = Field(default=None, ge=1)


class ItemBulkEntry(BaseModel):
    name: str = Field(min_length=1)
    maker: str = ""
    category: Category
    storage: Storage
    note: str = ""
    quantity: int = Field(default=1, ge=1)


class ItemBulkCreateRequest(BaseModel):
    """品目カタログからの複数選択・新規入力をまとめて登録する(全件検証してから書き込む)。"""

    items: list[ItemBulkEntry] = Field(min_length=1, max_length=50)
    owner_id: str | None = None  # 省略時はログインユーザー自身
