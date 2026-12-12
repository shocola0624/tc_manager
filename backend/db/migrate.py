"""SQL マイグレーションの適用。`db/migrations/NNNN_*.sql` を番号順に1回ずつ流す。

ORM を入れない小さな仕組み(依存を増やさない)。適用済みは schema_migrations に記録し、
各ファイルは1トランザクションで流すので、途中で失敗したら何も残らない。
使い方: cd backend && DATABASE_URL=... uv run python -m db.migrate
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import psycopg

MIGRATIONS_DIR = Path(__file__).parent / "migrations"


def migration_files() -> list[Path]:
    return sorted(MIGRATIONS_DIR.glob("[0-9][0-9][0-9][0-9]_*.sql"))


def migrate(conn: psycopg.Connection) -> list[str]:
    """未適用のマイグレーションを順に適用し、適用したファイル名を返す。"""
    with conn.transaction():
        conn.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations ("
            "version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
        )
        # 同時に2か所から流されても1つずつになるよう、移行の間だけ排他ロックを取る
        conn.execute("SELECT pg_advisory_xact_lock(80230601)")
        applied = {row[0] for row in conn.execute("SELECT version FROM schema_migrations")}
    done: list[str] = []
    for path in migration_files():
        if path.name in applied:
            continue
        with conn.transaction():
            conn.execute(path.read_text(encoding="utf-8"))
            conn.execute("INSERT INTO schema_migrations (version) VALUES (%s)", (path.name,))
        done.append(path.name)
    return done


def main() -> int:
    url = os.environ.get("DATABASE_URL")
    if not url:
        print("DATABASE_URL が未設定です", file=sys.stderr)
        return 1
    with psycopg.connect(url, autocommit=True) as conn:
        done = migrate(conn)
    print("適用: " + (", ".join(done) if done else "なし(最新です)"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
