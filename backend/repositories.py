from fastapi import Request

from sheets.repository import SheetRepository

# 正は Postgres(main.py が app.state に実装を置く)。型注釈の SheetRepository は
# 呼び口(read_all / append / update_by_key ...)を指す名前として残している。


def get_activities_current_window_repository(request: Request) -> SheetRepository:
    """ホーム画面向けの「直近の活動」。DB は全件を速く読めるので、窓の絞り込みはせず
    activities をそのまま返す(旧: Sheets の FILTER ビュー view_activities_current)。"""
    return request.app.state.activities_repo


def get_attendance_current_window_repository(request: Request) -> SheetRepository:
    """ホーム画面向けの出欠。attendance(rsvps)をそのまま返す(旧: view_attendance_current)。"""
    return request.app.state.attendance_repo


def get_users_repository(request: Request) -> SheetRepository:
    return request.app.state.users_repo


def get_items_repository(request: Request) -> SheetRepository:
    return request.app.state.items_repo


def get_activities_repository(request: Request) -> SheetRepository:
    return request.app.state.activities_repo


def get_attendance_repository(request: Request) -> SheetRepository:
    return request.app.state.attendance_repo


def get_assignments_repository(request: Request) -> SheetRepository:
    return request.app.state.assignments_repo


def get_budget_items_repository(request: Request) -> SheetRepository:
    return request.app.state.budget_items_repo


def get_tasks_repository(request: Request) -> SheetRepository:
    return request.app.state.tasks_repo


def get_task_assignees_repository(request: Request) -> SheetRepository:
    return request.app.state.task_assignees_repo


def get_shopping_presets_repository(request: Request) -> SheetRepository:
    return request.app.state.shopping_presets_repo


def get_task_presets_repository(request: Request) -> SheetRepository:
    return request.app.state.task_presets_repo


def get_attendance_checks_repository(request: Request) -> SheetRepository:
    return request.app.state.attendance_checks_repo
