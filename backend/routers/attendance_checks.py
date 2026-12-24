from __future__ import annotations

from datetime import datetime, timedelta

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from auth.dependencies import get_current_user
from errors import AppError
from repositories import (
    get_activities_repository,
    get_attendance_checks_repository,
    get_users_repository,
)
from sheets.parsing import parse_records
from sheets.repository import SheetRepository
from sheets.schemas import Activity, User
from timeutil import JST, now_iso8601

# 出欠確認(実際に来た人の記録。RSVP とは別)。出欠係は事前に決めず、活動の時間中なら
# ログイン中の誰でも始められる(2026-12-24 オーナー)。保存は全員分の入れ替えで、
# 同時に確認した場合は後から保存した方が残る(変更前後は audit_log に残る)。
router = APIRouter(
    prefix="/api/attendance-checks",
    tags=["attendance-checks"],
    dependencies=[Depends(get_current_user)],
)

# 開始の少し前〜終了の少し後まで。時間は仮置き(開始30分前〜終了3時間後)。
_BEFORE = timedelta(minutes=30)
_AFTER = timedelta(hours=3)


class AttendanceCheckEntry(BaseModel):
    discord_user_id: str
    present: bool


class AttendanceCheckRequest(BaseModel):
    entries: list[AttendanceCheckEntry]


class AttendanceCheckOut(BaseModel):
    activity_id: str
    discord_user_id: str
    present: bool
    checked_by: str
    checked_at: datetime


class AttendanceCheckResponse(BaseModel):
    data: list[AttendanceCheckOut]
    open: bool


def _find_activity(repo: SheetRepository, activity_id: str) -> Activity:
    for a in parse_records(repo.read_all(), Activity).valid:
        if a.activity_id == activity_id and a.is_active:
            return a
    raise AppError(404, "activity_not_found", "activity not found")


def is_check_open(activity: Activity, now: datetime) -> bool:
    start = activity.starts_at if activity.starts_at.tzinfo else activity.starts_at.replace(tzinfo=JST)
    end = start + timedelta(minutes=activity.duration_min)
    return start - _BEFORE <= now <= end + _AFTER


def _read(repo: SheetRepository, activity_id: str) -> list[AttendanceCheckOut]:
    rows = repo.read_where({"activity_id": activity_id})
    return [AttendanceCheckOut(**r) for r in rows]


@router.get("/{activity_id}", response_model=AttendanceCheckResponse)
async def get_attendance_check(
    activity_id: str,
    activities_repo: SheetRepository = Depends(get_activities_repository),
    checks_repo: SheetRepository = Depends(get_attendance_checks_repository),
) -> AttendanceCheckResponse:
    activity = _find_activity(activities_repo, activity_id)
    return AttendanceCheckResponse(
        data=_read(checks_repo, activity_id),
        open=is_check_open(activity, datetime.now(JST)),
    )


@router.put("/{activity_id}", response_model=AttendanceCheckResponse)
async def save_attendance_check(
    activity_id: str,
    payload: AttendanceCheckRequest,
    user: User = Depends(get_current_user),
    activities_repo: SheetRepository = Depends(get_activities_repository),
    checks_repo: SheetRepository = Depends(get_attendance_checks_repository),
    users_repo: SheetRepository = Depends(get_users_repository),
) -> AttendanceCheckResponse:
    activity = _find_activity(activities_repo, activity_id)
    now = datetime.now(JST)
    if not is_check_open(activity, now):
        raise AppError(409, "check_not_open", "attendance check is not open for this activity")
    known = {u.discord_user_id for u in parse_records(users_repo.read_all(), User).valid}
    seen: set[str] = set()
    records = []
    for entry in payload.entries:
        if entry.discord_user_id not in known:
            raise AppError(422, "unknown_user", "unknown user in entries")
        if entry.discord_user_id in seen:
            continue
        seen.add(entry.discord_user_id)
        records.append(
            {
                "discord_user_id": entry.discord_user_id,
                "present": "TRUE" if entry.present else "FALSE",
                "checked_by": user.discord_user_id,
                "checked_at": now_iso8601(),
            }
        )
    checks_repo.replace_where({"activity_id": activity_id}, records)
    return AttendanceCheckResponse(data=_read(checks_repo, activity_id), open=True)
