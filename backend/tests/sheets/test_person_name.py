import pytest

from sheets.person_name import normalize_person_name


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("山田 太郎", "山田 太郎"),
        ("山田　太郎", "山田 太郎"),
        ("  山田   太郎  ", "山田 太郎"),
        ("山田太郎", "山田太郎"),
        ("Taro  Yamada", "Taro Yamada"),
    ],
)
def test_normalize_person_name(raw, expected):
    assert normalize_person_name(raw) == expected
