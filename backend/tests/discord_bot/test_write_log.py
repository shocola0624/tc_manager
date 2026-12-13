import logging

import pytest

from discord_bot.write_log import log_write

_CONTEXT = {
    "actor_name": "Alice",
    "actor_id": "u1",
    "sheet_name": "items",
    "operation": "update",
    "record": {"item_id": "item_1"},
}


async def test_successful_write_runs_the_function():
    written = []

    await log_write(lambda: written.append("done"), **_CONTEXT)

    assert written == ["done"]


async def test_failed_write_is_logged_with_actor_and_reraised(caplog):
    def _boom():
        raise ValueError("boom")

    with caplog.at_level(logging.ERROR), pytest.raises(ValueError, match="boom"):
        await log_write(_boom, **_CONTEXT)

    message = caplog.text
    assert "items.update" in message
    assert "Alice(u1)" in message
    assert "item_id=item_1" in message
