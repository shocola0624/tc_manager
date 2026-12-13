import pytest

from sheets.kana import normalize_kana


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("", ""),
        ("   ", ""),
        ("やまだ たろう", "やまだ たろう"),
        ("ヤマダ　タロウ", "やまだ たろう"),  # 全角空白・カタカナ
        ("ﾔﾏﾀﾞ", "やまだ"),  # 半角カナ(濁点つき)
        ("コーヒー", "こーひー"),
        ("  やまだ   たろう ", "やまだ たろう"),
    ],
)
def test_normalize_kana_accepts_and_unifies(raw, expected):
    assert normalize_kana(raw) == expected


@pytest.mark.parametrize("raw", ["山田", "Yamada", "やまだ1", "やまだ!"])
def test_normalize_kana_rejects_other_characters(raw):
    with pytest.raises(ValueError):
        normalize_kana(raw)
