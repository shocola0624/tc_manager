"""DB テストは実際の Postgres を使う(制約・ON CONFLICT はモックでは確かめられない)。
TEST_DATABASE_URL が無ければスキップする。各テストは新しいスキーマで走り、終わると消す。"""

from __future__ import annotations

import os
import uuid

import psycopg
import pytest

from db.connection import Database
from db.migrate import migrate

TEST_URL = os.environ.get("TEST_DATABASE_URL")


@pytest.fixture
def database():
    if not TEST_URL:
        pytest.skip("TEST_DATABASE_URL が未設定です")
    schema = f"t_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(TEST_URL, autocommit=True) as admin:
        admin.execute(f'CREATE SCHEMA "{schema}"')
    url = f"{TEST_URL}{'&' if '?' in TEST_URL else '?'}options=-csearch_path%3D{schema}"
    with psycopg.connect(url, autocommit=True) as conn:
        migrate(conn)
    yield Database(url)
    with psycopg.connect(TEST_URL, autocommit=True) as admin:
        admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
