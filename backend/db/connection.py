"""Postgres への接続。

Vercel の関数は呼び出しごとに起動するため、接続プールは持たない。接続先は
プーラー経由の URL(Neon の `-pooler` ホスト)を DATABASE_URL に入れる前提。
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

import psycopg


class Database:
    def __init__(self, url: str) -> None:
        self._url = url

    @contextmanager
    def connection(self) -> Iterator[psycopg.Connection]:
        """1つのトランザクション。with を抜けるとコミット、例外ならロールバック。"""
        with psycopg.connect(self._url) as conn:
            yield conn
