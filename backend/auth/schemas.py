from pydantic import BaseModel, Field, field_validator

from sheets.kana import normalize_kana
from sheets.schemas import Role


class _KanaMixin(BaseModel):
    name_kana: str = Field(default="", max_length=100)

    @field_validator("name_kana")
    @classmethod
    def _normalize_kana(cls, value: str) -> str:
        return normalize_kana(value)


class RegisterRequest(_KanaMixin):
    name: str = Field(min_length=1, max_length=100)


class UpdateProfileRequest(_KanaMixin):
    """自分自身の氏名・ふりがな・学年のみを更新する(role/is_active/locale は対象外)。"""

    name: str = Field(min_length=1, max_length=100)
    grade: str = Field(default="", max_length=20)


class CurrentUserResponse(BaseModel):
    discord_user_id: str
    name: str
    role: Role
    is_active: bool
    locale: str
    grade: str = ""
    name_kana: str = ""
