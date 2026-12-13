"""氏名の整形。

姓と名の間は半角スペース1つにそろえる(全角スペース・連続する空白・前後の空白を直す)。
空白が無い名前もそのまま受け付ける(必須にしない)。姓だけで呼ぶ・姓で並べる機能は、空白があるときだけ使う。
"""

from __future__ import annotations

import re


def normalize_person_name(value: str) -> str:
    return re.sub(r"\s+", " ", value.replace("　", " ")).strip()
