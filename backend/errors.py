from __future__ import annotations

import logging
import re

import psycopg
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)

_STATUS_CODE_FALLBACK_CODES = {
    401: "not_authenticated",
    403: "forbidden",
    404: "not_found",
    409: "conflict",
    422: "validation_error",
}


class AppError(HTTPException):
    """業務エラー用の例外。code は安定した機械可読キーで、フロントは t(`errors.${code}`) で表示文言に変換する。

    detail は非翻訳のデバッグ用文字列であり、UI にそのまま出す前提ではない。
    """

    def __init__(self, status_code: int, code: str, detail: str | None = None) -> None:
        super().__init__(status_code=status_code, detail=detail)
        self.code = code


def _error_response(status_code: int, code: str, detail: str | None) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"error": {"code": code, "detail": detail}})


async def _http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
    code = getattr(exc, "code", None) or _STATUS_CODE_FALLBACK_CODES.get(exc.status_code, "error")
    detail = exc.detail if isinstance(exc.detail, str) else None
    return _error_response(exc.status_code, code, detail)


async def _validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    return _error_response(422, "validation_error", str(exc))


async def _unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("unhandled error while processing %s %s", request.method, request.url.path)
    # 原因が分からないと直せないので、例外の種類名だけは画面に出す(メッセージ本文は出さない)
    return _error_response(500, "internal_error", type(exc).__name__)


async def _integrity_error_handler(request: Request, exc: psycopg.errors.IntegrityError) -> JSONResponse:
    """DB の制約違反(存在しない参照・重複・範囲外)は、サーバーの故障ではなく入力の問題として返す。"""
    logger.warning("constraint violation on %s %s: %s", request.method, request.url.path, exc)
    if isinstance(exc, psycopg.errors.UniqueViolation):
        return _error_response(409, "conflict", None)
    return _error_response(422, "validation_error", None)


_SECRET_PATTERNS = [
    (re.compile(r"[a-z]+://\S+"), "<接続先>"),
    (re.compile(r"(?i)password\s*=\s*\S+"), "password=<伏せ字>"),
]


def _safe_db_message(exc: Exception) -> str:
    """DB のエラー文から、接続 URL とパスワードを伏せて1行にする(画面に出すため)。"""
    text = " ".join(str(exc).split()) or type(exc).__name__
    for pattern, replacement in _SECRET_PATTERNS:
        text = pattern.sub(replacement, text)
    return text[:300]


async def _database_unavailable_handler(request: Request, exc: psycopg.OperationalError) -> JSONResponse:
    """DB に接続できない・途中で切れた。アプリの故障ではなく接続の問題として、内容つきで返す。"""
    logger.error("database unavailable on %s %s: %s", request.method, request.url.path, exc)
    return _error_response(503, "database_unavailable", _safe_db_message(exc))


async def _database_error_handler(request: Request, exc: psycopg.Error) -> JSONResponse:
    """表がない・列がないなど、DB が返したその他のエラー。原因が分かるよう、伏せ字にした内容つきで返す。"""
    logger.exception("database error on %s %s", request.method, request.url.path)
    return _error_response(500, "database_error", f"{type(exc).__name__}: {_safe_db_message(exc)}")


def install_exception_handlers(app: FastAPI) -> None:
    """アプリ全体のエラーレスポンス形式を {"error": {"code": ..., "detail": ...}} に統一する"""
    app.add_exception_handler(HTTPException, _http_exception_handler)
    app.add_exception_handler(RequestValidationError, _validation_exception_handler)
    app.add_exception_handler(psycopg.errors.IntegrityError, _integrity_error_handler)
    app.add_exception_handler(psycopg.OperationalError, _database_unavailable_handler)
    app.add_exception_handler(psycopg.Error, _database_error_handler)
    app.add_exception_handler(Exception, _unhandled_exception_handler)
