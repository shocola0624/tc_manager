"""ふりがなの正規化と検証。

ひらがなで保存する(並び替え・検索を揃えるため)。カタカナで入力されたら、ひらがなへ直す。
使える文字はひらがな・長音(ー)・中黒(・)・空白のみ。漢字や英数字は受け付けない。
"""

from __future__ import annotations

import re
import unicodedata

_ALLOWED = re.compile(r"^[ぁ-ゖー・ ]+$")


def normalize_kana(value: str) -> str:
    """空文字はそのまま返す(未登録)。不正な文字があれば ValueError。"""
    text = unicodedata.normalize("NFKC", value).strip()
    if not text:
        return ""
    # カタカナ(ァ〜ヶ)をひらがなへ。NFKC で半角カナも全角になっている
    text = "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in text)
    text = re.sub(r"[ \u3000]+", " ", text)
    if not _ALLOWED.match(text):
        raise ValueError("ふりがなはひらがなで入力してください")
    return text
