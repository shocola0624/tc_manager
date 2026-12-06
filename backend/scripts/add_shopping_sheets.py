"""買い物機能向け: budget_items に列を追加し、shopping_presets シートを作る(CLAUDE.md §8)。

- budget_items に quantity / unit_price_jpy / purchased / assignee_id 列を足す
  (既にある列はそのまま。既存行は空欄のままでよい: 個数=1・未購入として扱われる)
- shopping_presets シート(定番)を新規作成する。既にあればヘッダーだけ合わせる
データ行には一切触れない(冪等)。一回限りの手動実行用。

使い方:
    cd backend && source .venv/bin/activate && python scripts/add_shopping_sheets.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sheets.client import SheetsClient  # noqa: E402
from sheets.config import Settings  # noqa: E402

BUDGET_SHEET = "budget_items"
NEW_BUDGET_COLUMNS = ["quantity", "unit_price_jpy", "purchased", "assignee_id"]
PRESETS_SHEET = "shopping_presets"
PRESETS_HEADER = ["preset_id", "label", "unit_price_jpy", "default_quantity", "is_active"]


def main() -> None:
    client = SheetsClient.from_settings(Settings())

    header = client.get_header_row(BUDGET_SHEET)
    print(f"[{BUDGET_SHEET}] current header: {header}")
    missing = [c for c in NEW_BUDGET_COLUMNS if c not in header]
    if missing:
        client.update_row(BUDGET_SHEET, 1, [*header, *missing])
        print(f"[{BUDGET_SHEET}] added columns: {missing}")
    else:
        print(f"[{BUDGET_SHEET}] all columns already exist; nothing to do")

    if PRESETS_SHEET not in set(client.list_sheet_titles()):
        print(f"[{PRESETS_SHEET}] creating")
        client.create_sheet(PRESETS_SHEET)
    else:
        print(f"[{PRESETS_SHEET}] already exists, updating header only")
    client.update_row(PRESETS_SHEET, 1, PRESETS_HEADER)
    print(f"done. {PRESETS_SHEET}: header={client.get_header_row(PRESETS_SHEET)}")


if __name__ == "__main__":
    main()
