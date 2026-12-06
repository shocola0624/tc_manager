"""Vercel の Python Function としてバックエンド(backend/main.py の FastAPI)を公開する入口。

画面(React)と API を同じドメインで配信する。バックエンドのパス(`/api/*` `/auth/*`
`/discord/*`)はそのままで、vercel.json の rewrites がそれらをこの関数へ送る。
ログイン用 Cookie は SameSite=Lax なので、画面と API が同じサイトにあることが前提になっている。

ローカル開発(`uvicorn main:app`)はこのファイルを通らない。
"""

from __future__ import annotations

import asyncio
import sys
from contextlib import AsyncExitStack
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from main import app as backend_app  # noqa: E402


class VercelAdapter:
    """FastAPI アプリを Vercel 上で動かすための薄い ASGI ラッパー。

    - lifespan(Sheets クライアントや httpx クライアントの初期化)を確実に1回走らせる。
      サーバーレス実行環境が lifespan イベントを送ってこない場合や、リクエストごとに
      イベントループが替わる場合でも、そのループ上で初期化し直す(httpx の
      AsyncClient はイベントループに紐づくため)
    """

    def __init__(self, app: Any) -> None:
        self._app = app
        self._loop: asyncio.AbstractEventLoop | None = None
        self._stack: AsyncExitStack | None = None
        self._lock: asyncio.Lock | None = None
        self._lock_loop: asyncio.AbstractEventLoop | None = None

    async def _ensure_started(self) -> None:
        loop = asyncio.get_running_loop()
        if self._loop is loop:
            return
        if self._lock is None or self._lock_loop is not loop:
            self._lock = asyncio.Lock()
            self._lock_loop = loop
        async with self._lock:
            if self._loop is loop:
                return
            stack = AsyncExitStack()
            await stack.enter_async_context(self._app.router.lifespan_context(self._app))
            self._stack = stack
            self._loop = loop

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] == "lifespan":
            while True:
                message = await receive()
                if message["type"] == "lifespan.startup":
                    await self._ensure_started()
                    await send({"type": "lifespan.startup.complete"})
                elif message["type"] == "lifespan.shutdown":
                    if self._stack is not None:
                        await self._stack.aclose()
                    await send({"type": "lifespan.shutdown.complete"})
                    return

        await self._ensure_started()
        await self._app(scope, receive, send)


app = VercelAdapter(backend_app)
