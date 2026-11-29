"""持ち物の個数対応: items と assignments に quantity 列を追加する(CLAUDE.md §8)。

既にヘッダーに quantity が存在するシートは何もしない(冪等)。既存の列や行データには
触れず、ヘッダー行の末尾に 1 セル追記するだけ。空欄は 1 として扱われるため、既存行の
バックフィルは不要。

一回限りの手動実行用スクリプト(add_grade_column.py と同じ位置づけ)。

使い方:
    cd backend && source .venv/bin/activate && python scripts/add_quantity_columns.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sheets.client import SheetsClient  # noqa: E402
from sheets.config import Settings  # noqa: E402

SHEET_NAMES = ("items", "assignments")
COLUMN_NAME = "quantity"


def main() -> None:
    settings = Settings()
    client = SheetsClient.from_settings(settings)

    for sheet_name in SHEET_NAMES:
        header = client.get_header_row(sheet_name)
        print(f"[{sheet_name}] current header: {header}")
        if COLUMN_NAME in header:
            print(f"[{sheet_name}] '{COLUMN_NAME}' column already exists; nothing to do")
            continue
        new_header = [*header, COLUMN_NAME]
        client.update_row(sheet_name, 1, new_header)
        print(f"[{sheet_name}] added '{COLUMN_NAME}' column: {new_header}")


if __name__ == "__main__":
    main()
