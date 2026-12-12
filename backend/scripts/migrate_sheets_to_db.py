"""Sheets の全データを Postgres へ取り込む(一度きり。docs/db-redesign.md §8)。

既定は予行演習(最後にロールバックして、取り込み件数とスキップ理由だけを表示)。
本番投入は --commit。スキーマは先に `python -m db.migrate` で作っておく。

使い方:
    cd backend
    DATABASE_URL=... uv run python scripts/migrate_sheets_to_db.py            # 予行演習
    DATABASE_URL=... uv run python scripts/migrate_sheets_to_db.py --commit   # 本投入
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import psycopg

from db.importer import import_sheets
from sheets.client import SheetsClient
from sheets.config import Settings
from sheets.repository import SheetRepository

# 読めなければ中止するシート(読めないまま空で取り込むと、データが欠けたまま本投入されてしまう)
REQUIRED = ["users", "items", "activities", "attendance", "assignments", "budget_items"]
# 後から足したシート。まだ作っていなければ空として扱い、その旨を表示する
OPTIONAL = ["tasks", "task_assignees", "task_presets", "shopping_presets", "reminder_log"]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--commit", action="store_true", help="ロールバックせず本当に書き込む")
    args = parser.parse_args()
    url = os.environ.get("DATABASE_URL")
    if not url:
        print("DATABASE_URL が未設定です", file=sys.stderr)
        return 1

    client = SheetsClient.from_settings(Settings())
    data = {}
    for name in REQUIRED:
        data[name] = SheetRepository(client, name).read_all()  # 失敗したらここで中止
    for name in OPTIONAL:
        try:
            data[name] = SheetRepository(client, name).read_all()
        except Exception as exc:  # noqa: BLE001
            print(f"注意: シート {name} を読めなかったので空として扱います: {exc}", file=sys.stderr)
            data[name] = []
    with psycopg.connect(url) as conn:
        report = import_sheets(conn, data, commit=args.commit)
    print(report.render())
    print("\n本投入しました。" if args.commit else "\n予行演習です(何も書き込んでいません)。--commit で本投入します。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
