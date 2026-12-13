"""SheetRepository と同じ呼び口(文字列の dict)を持つ Postgres 版リポジトリ。

既存のルータ・スキーマ(Pydantic)を変えずに保存先だけを差し替えるための土台。
値の変換(bool ↔ "TRUE"/"FALSE"、timestamptz ↔ ISO 文字列、NULL ↔ "")は列の型から決める。
SQL の識別子はテーブルの実在列に限り、値は必ずパラメータで渡す。
更新・UPSERT・削除は1文で完結し、読んでから書く処理(read-modify-write)を持たない。
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime

from psycopg import sql

from sheets.exceptions import RowNotFoundError

from .audit import EXCLUDED_TABLES, write_audit
from .connection import Database

_BOOL_TRUE = {"TRUE", "1", "T", "YES"}


class DbRepository:
    def __init__(self, db: Database, table: str) -> None:
        self._db = db
        self._table = table
        self._columns: dict[str, tuple[str, bool]] | None = None  # 列名 → (型, NULL可)
        self._pk: list[str] | None = None
        self._audited = table not in EXCLUDED_TABLES

    # ---- 履歴(audit_log) --------------------------------------------------
    def _pk_columns(self) -> list[str]:
        if self._pk is None:
            with self._db.connection() as conn:
                rows = conn.execute(
                    "SELECT a.attname FROM pg_index i "
                    "JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey) "
                    "WHERE i.indrelid = to_regclass(%s) AND i.indisprimary ORDER BY array_position(i.indkey, a.attnum)",
                    (self._table,),
                ).fetchall()
            self._pk = [r[0] for r in rows]
        return self._pk

    def _row_key(self, row: Mapping[str, object]) -> str:
        pk = self._pk_columns()
        return ":".join(str(row[c]) for c in pk if c in row) if pk else ""

    @staticmethod
    def _fetch_rows(cur) -> list[dict[str, object]]:
        names = [d.name for d in cur.description or []]
        return [dict(zip(names, row, strict=True)) for row in cur.fetchall()]

    def _audit(self, conn, operation: str, before, after) -> None:
        if not self._audited:
            return
        row = after if after is not None else before
        write_audit(conn, self._table, self._row_key(row), operation, before, after)

    def _where(self, columns: Sequence[str]) -> sql.Composed:
        return sql.SQL(" AND ").join(sql.SQL("{} = {}").format(sql.Identifier(c), sql.Placeholder()) for c in columns)

    # ---- 列情報と値の変換 -------------------------------------------------
    def _column_types(self) -> dict[str, tuple[str, bool]]:
        if self._columns is None:
            with self._db.connection() as conn:
                rows = conn.execute(
                    "SELECT column_name, data_type, is_nullable FROM information_schema.columns "
                    "WHERE table_schema = current_schema() AND table_name = %s",
                    (self._table,),
                ).fetchall()
            if not rows:
                raise ValueError(f"テーブル {self._table} が存在しません")
            self._columns = {name: (dtype, nullable == "YES") for name, dtype, nullable in rows}
        return self._columns

    def _check_columns(self, names: Sequence[str]) -> None:
        unknown = [n for n in names if n not in self._column_types()]
        if unknown:
            raise ValueError(f"{self._table}: 未知の列 {unknown}")

    def _to_db(self, column: str, value: str) -> object:
        dtype, nullable = self._column_types()[column]
        if value == "":
            if nullable:
                return None
            return "" if dtype == "text" else _OMIT
        if dtype == "boolean":
            return value.strip().upper() in _BOOL_TRUE
        if dtype in ("integer", "bigint", "smallint"):
            return int(value)
        if dtype.startswith("timestamp"):
            return datetime.fromisoformat(value)
        return value

    @staticmethod
    def _from_db(value: object) -> str:
        if value is None:
            return ""
        if isinstance(value, bool):
            return "TRUE" if value else "FALSE"
        if isinstance(value, datetime):
            return value.isoformat()
        return str(value)

    def _convert(self, record: Mapping[str, str]) -> dict[str, object]:
        record = self._record_in(record)
        self._check_columns(list(record))
        converted = {col: self._to_db(col, val) for col, val in record.items()}
        return {col: val for col, val in converted.items() if val is not _OMIT}

    # ---- 契約の違いを吸収する差し込み口(サブクラスで上書き) -----------------
    def _record_in(self, record: Mapping[str, str]) -> Mapping[str, str]:
        """アプリ(シート互換)のレコード → DB の列。既定はそのまま。"""
        return record

    def _record_out(self, record: dict[str, str]) -> dict[str, str]:
        """DB の行 → アプリ(シート互換)のレコード。既定はそのまま。"""
        return record

    # ---- 読み取り ---------------------------------------------------------
    def read_all(self) -> list[dict[str, str]]:
        return self.read_where({})

    def read_where(self, equals: Mapping[str, str]) -> list[dict[str, str]]:
        """列の一致で絞って読む(全件を読まない)。"""
        self._check_columns(list(equals))
        where = sql.SQL(" AND ").join(
            sql.SQL("{} = {}").format(sql.Identifier(c), sql.Placeholder()) for c in equals
        )
        query = sql.SQL("SELECT * FROM {}").format(sql.Identifier(self._table))
        if equals:
            query += sql.SQL(" WHERE ") + where
        params = [self._to_db(c, v) for c, v in equals.items()]
        with self._db.connection() as conn:
            cur = conn.execute(query, params)
            names = [d.name for d in cur.description or []]
            rows = [dict(zip(names, map(self._from_db, row), strict=True)) for row in cur.fetchall()]
        return [self._record_out(row) for row in rows]

    # ---- 書き込み ---------------------------------------------------------
    def append(self, record: Mapping[str, str]) -> None:
        self.append_many([record])

    def append_many(self, records: Sequence[Mapping[str, str]]) -> None:
        """複数行を1トランザクションで追加する(途中で失敗したら1行も入らない)。"""
        if not records:
            return
        with self._db.connection() as conn:
            for record in records:
                self._insert(conn, self._convert(record))

    def _insert(self, conn, values: Mapping[str, object]) -> None:
        cols = list(values)
        query = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(
            sql.Identifier(self._table),
            sql.SQL(", ").join(map(sql.Identifier, cols)),
            sql.SQL(", ").join(sql.Placeholder() for _ in cols),
        )
        cur = conn.execute(query + sql.SQL(" RETURNING *"), [values[c] for c in cols])
        for row in self._fetch_rows(cur):
            self._audit(conn, "insert", None, row)

    def update_by_key(self, key_column: str, key_value: str, record: Mapping[str, str]) -> None:
        self.update_by_keys([key_column], [key_value], record)

    def update_by_keys(
        self, key_columns: Sequence[str], key_values: Sequence[str], record: Mapping[str, str]
    ) -> None:
        self._check_columns(list(key_columns))
        values = self._convert(record)
        keys = {c: self._to_db(c, v) for c, v in zip(key_columns, key_values, strict=True)}
        if not values:
            return
        query = sql.SQL("UPDATE {} SET {} WHERE {}").format(
            sql.Identifier(self._table),
            sql.SQL(", ").join(sql.SQL("{} = {}").format(sql.Identifier(c), sql.Placeholder()) for c in values),
            sql.SQL(" AND ").join(sql.SQL("{} = {}").format(sql.Identifier(c), sql.Placeholder()) for c in keys),
        )
        with self._db.connection() as conn:
            before_rows = {}
            if self._audited:
                cur = conn.execute(
                    sql.SQL("SELECT * FROM {} WHERE {} FOR UPDATE").format(
                        sql.Identifier(self._table), self._where(list(keys))
                    ),
                    list(keys.values()),
                )
                before_rows = {self._row_key(r): r for r in self._fetch_rows(cur)}
            cur = conn.execute(query + sql.SQL(" RETURNING *"), [*values.values(), *keys.values()])
            after_rows = self._fetch_rows(cur)
            for after in after_rows:
                before = before_rows.get(self._row_key(after))
                if before != after:
                    self._audit(conn, "update", before, after)
            if cur.rowcount == 0:
                raise RowNotFoundError(f"{self._table}: key={dict(zip(key_columns, key_values, strict=True))} が見つかりません")

    def upsert_by_key(self, key_column: str, key_value: str, record: Mapping[str, str]) -> None:
        self.upsert_by_keys([key_column], [key_value], record)

    def upsert_by_keys(
        self, key_columns: Sequence[str], key_values: Sequence[str], record: Mapping[str, str]
    ) -> None:
        """INSERT ... ON CONFLICT DO UPDATE の1文。key_columns は主キーか UNIQUE 制約と一致させる。"""
        full = {**dict(zip(key_columns, key_values, strict=True)), **record}
        values = self._convert(full)
        cols = list(values)
        updates = [c for c in cols if c not in key_columns]
        action = (
            sql.SQL("DO UPDATE SET ")
            + sql.SQL(", ").join(sql.SQL("{0} = EXCLUDED.{0}").format(sql.Identifier(c)) for c in updates)
            if updates
            else sql.SQL("DO NOTHING")
        )
        query = (
            sql.SQL("INSERT INTO {} ({}) VALUES ({}) ON CONFLICT ({}) ").format(
                sql.Identifier(self._table),
                sql.SQL(", ").join(map(sql.Identifier, cols)),
                sql.SQL(", ").join(sql.Placeholder() for _ in cols),
                sql.SQL(", ").join(map(sql.Identifier, key_columns)),
            )
            + action
        )
        with self._db.connection() as conn:
            before = None
            if self._audited:
                cur = conn.execute(
                    sql.SQL("SELECT * FROM {} WHERE {} FOR UPDATE").format(
                        sql.Identifier(self._table), self._where(list(key_columns))
                    ),
                    [values[c] for c in key_columns],
                )
                found = self._fetch_rows(cur)
                before = found[0] if found else None
            cur = conn.execute(query + sql.SQL(" RETURNING *"), [values[c] for c in cols])
            for after in self._fetch_rows(cur):
                if before != after:
                    self._audit(conn, "update" if before else "insert", before, after)

    def delete_by_keys(self, key_columns: Sequence[str], key_values: Sequence[str]) -> int:
        """物理削除(履歴が不要な子表のみ。呼び出し側が audit_log に残す)。削除した行数を返す。"""
        self._check_columns(list(key_columns))
        query = sql.SQL("DELETE FROM {} WHERE {}").format(
            sql.Identifier(self._table),
            sql.SQL(" AND ").join(sql.SQL("{} = {}").format(sql.Identifier(c), sql.Placeholder()) for c in key_columns),
        )
        params = [self._to_db(c, v) for c, v in zip(key_columns, key_values, strict=True)]
        with self._db.connection() as conn:
            cur = conn.execute(query + sql.SQL(" RETURNING *"), params)
            deleted = self._fetch_rows(cur)
            for row in deleted:
                self._audit(conn, "delete", row, None)
            return len(deleted)

    def replace_where(
        self, equals: Mapping[str, str], records: Sequence[Mapping[str, str]]
    ) -> None:
        """条件に合う行を、records で入れ替える(1トランザクション)。task_assignees の
        担当者入れ替えなど、Sheets の replace_all が持っていた競合を DB のトランザクションで解く。"""
        self._check_columns(list(equals))
        with self._db.connection() as conn:
            cur = conn.execute(
                sql.SQL("DELETE FROM {} WHERE {} RETURNING *").format(
                    sql.Identifier(self._table), self._where(list(equals))
                ),
                [self._to_db(c, v) for c, v in equals.items()],
            )
            deleted = self._fetch_rows(cur)
            inserted: list[dict[str, object]] = []
            for record in records:
                values = self._convert({**equals, **record})
                cols = list(values)
                cur = conn.execute(
                    sql.SQL("INSERT INTO {} ({}) VALUES ({}) RETURNING *").format(
                        sql.Identifier(self._table),
                        sql.SQL(", ").join(map(sql.Identifier, cols)),
                        sql.SQL(", ").join(sql.Placeholder() for _ in cols),
                    ),
                    [values[c] for c in cols],
                )
                inserted.extend(self._fetch_rows(cur))
            # 入れ替えで変わらなかった行は履歴に残さない(消して同じものを入れ直しただけ)
            unchanged = [row for row in deleted if row in inserted]
            for row in unchanged:
                deleted.remove(row)
                inserted.remove(row)
            for row in deleted:
                self._audit(conn, "delete", row, None)
            for row in inserted:
                self._audit(conn, "insert", None, row)


class _Omit:
    """空文字で「列を指定しない(DB の既定値に任せる)」を表す目印。"""


_OMIT = _Omit()
