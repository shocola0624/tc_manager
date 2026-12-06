from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from ._coerce import empty_str_to_none, parse_bool_default_true


class TaskPreset(BaseModel):
    """タスクの定番(毎回同じ活動準備タスク)。活動日の追加時に、活動日からの相対日数で
    期限を決めてまとめて作る。due_offset_days が空なら期限なし(活動詳細にだけ出る)。"""

    model_config = ConfigDict(str_strip_whitespace=True)

    preset_id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    # 活動日の何日前/後か(例: -1 = 前日、0 = 当日)。空欄は期限なし。
    due_offset_days: Annotated[int | None, BeforeValidator(empty_str_to_none)] = None
    # 期限があるときの時刻(HH:MM)。空欄は 12:00。
    due_time: str = ""
    # 担当者の discord_user_id。空欄は未定。
    assignee_id: str = ""
    is_active: Annotated[bool, BeforeValidator(parse_bool_default_true)] = True
