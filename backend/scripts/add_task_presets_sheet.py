"""タスクの定番機能向け: task_presets シートを作る(CLAUDE.md §8)。

既にあればヘッダーだけ合わせる。データ行には触れない(冪等)。一回限りの手動実行用。
期限なしのタスクは tasks.due_at を空欄にするだけなので、列の追加は不要。

使い方:
    cd backend && source .venv/bin/activate && python scripts/add_task_presets_sheet.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sheets.client import SheetsClient  # noqa: E402
from sheets.config import Settings  # noqa: E402

SHEET = "task_presets"
HEADER = ["preset_id", "title", "due_offset_days", "due_time", "assignee_id", "is_active"]


def main() -> None:
    client = SheetsClient.from_settings(Settings())
    if SHEET not in set(client.list_sheet_titles()):
        print(f"[{SHEET}] creating")
        client.create_sheet(SHEET)
    else:
        print(f"[{SHEET}] already exists, updating header only")
    client.update_row(SHEET, 1, HEADER)
    print(f"done. header={client.get_header_row(SHEET)}")


if __name__ == "__main__":
    main()
