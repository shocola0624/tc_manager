from __future__ import annotations

import re
import unicodedata

from .schemas.common import Category

_WHITESPACE = re.compile(r"\s+")


def normalize_text(value: str) -> str:
    """同一品判定用の正規化(NFKC・大文字小文字無視・空白の圧縮)。

    フロント(frontend/src/items/grouping.ts)の normalizeText と同じ規則に保つこと。
    """
    return _WHITESPACE.sub(" ", unicodedata.normalize("NFKC", value)).strip().casefold()


def group_key(name: str, maker: str, category: Category | str) -> tuple[str, str, str]:
    """「同一品」を束ねるための表示・集計用キー。参照用の ID ではない(CLAUDE.md §4:
    品名を自然キーにして参照してはならない。assignments が参照するのは常に item_id)。"""
    category_value = category.value if isinstance(category, Category) else category
    return (normalize_text(name), normalize_text(maker), category_value)
