from __future__ import annotations

import logging
from collections.abc import Callable, Mapping

logger = logging.getLogger(__name__)

_MAX_VALUE_LEN = 300


def _format_record(record: Mapping[str, str]) -> str:
    text = ", ".join(f"{key}={value}" for key, value in record.items()) or "(なし)"
    return text[:_MAX_VALUE_LEN]


async def log_write(
    write_fn: Callable[[], None],
    *,
    actor_name: str,
    actor_id: str,
    sheet_name: str,
    operation: str,
    record: Mapping[str, str],
) -> None:
    """書き込みを実行し、失敗したら実行者・対象・内容をサーバーのログ(Vercel の Logs)に残して再送出する。

    変更の履歴(誰が・いつ・何を、変更前後の値つき)は DB の audit_log にリポジトリが残す。
    Discord には何も投稿しない。呼び出し元の既存のエラーハンドリング(AppError への変換等)は変えない。
    """
    try:
        write_fn()
    except Exception:
        logger.exception(
            "write failed: %s.%s actor=%s(%s) record=[%s]",
            sheet_name,
            operation,
            actor_name,
            actor_id,
            _format_record(record),
        )
        raise
