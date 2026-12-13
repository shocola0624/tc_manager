from __future__ import annotations

import logging
from collections.abc import Callable, Mapping

from auth.discord_client import DiscordBotClient

logger = logging.getLogger(__name__)

_COLOR_SUCCESS = 0x57F287
_COLOR_FAILURE = 0xED4245
_MAX_FIELD_LEN = 1000


def _format_record(record: Mapping[str, str]) -> str:
    if not record:
        return "(なし)"
    text = "\n".join(f"{key}: {value}" for key, value in record.items())
    return text[:_MAX_FIELD_LEN]


async def _post_failure_notice(
    bot_client: DiscordBotClient,
    channel_id: str,
    *,
    actor_name: str,
    actor_id: str,
    sheet_name: str,
    operation: str,
    record: Mapping[str, str],
    error: Exception | None,
) -> None:
    """書き込みの失敗を Discord のチャンネルへ知らせる(運用者向け。チャンネルが未設定なら何もしない)。

    成功した書き込みは Discord に出さない。誰が何をどう変えたかは DB の audit_log に残る。
    部員向けの表示文言ではないため translate() は通さない(エラー内容も技術的な文字列)。
    投稿自体の失敗(チャンネルの削除・Bot権限不足等)は握りつぶし、呼び出し元の
    書き込み結果には影響させない(discord_bot/notifications.py と同じベストエフォート方針)。
    """
    if not channel_id:
        return
    if error is None:
        embed = {
            "color": _COLOR_SUCCESS,
            "title": f"✅ {sheet_name}.{operation}",
            "description": f"実行者: {actor_name} ({actor_id})",
            "fields": [{"name": "書き込み内容", "value": f"```\n{_format_record(record)}\n```"}],
        }
    else:
        embed = {
            "color": _COLOR_FAILURE,
            "title": f"❌ {sheet_name}.{operation} 失敗",
            "description": f"実行者: {actor_name} ({actor_id})",
            "fields": [
                {"name": "試みた書き込み内容", "value": f"```\n{_format_record(record)}\n```"},
                {"name": "エラー", "value": f"```\n{str(error)[:_MAX_FIELD_LEN]}\n```"},
            ],
        }
    try:
        await bot_client.create_message(channel_id, {"embeds": [embed]})
    except Exception:
        logger.exception("failed to post write log to discord")


async def log_write(
    write_fn: Callable[[], None],
    *,
    bot_client: DiscordBotClient,
    channel_id: str,
    actor_name: str,
    actor_id: str,
    sheet_name: str,
    operation: str,
    record: Mapping[str, str],
) -> None:
    """書き込みを実行し、失敗したときだけ Discord のチャンネルへ知らせる(未設定なら知らせない)。

    変更の履歴(誰が・いつ・何を)は DB の audit_log にリポジトリが残すので、ここでは扱わない。
    write_fn 内で例外が発生した場合は失敗を知らせたうえで例外を再送出する。
    呼び出し元の既存のエラーハンドリング(AppError への変換等)は変えない。
    """
    try:
        write_fn()
    except Exception as exc:
        await _post_failure_notice(
            bot_client,
            channel_id,
            actor_name=actor_name,
            actor_id=actor_id,
            sheet_name=sheet_name,
            operation=operation,
            record=record,
            error=exc,
        )
        raise
