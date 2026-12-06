import json
from unittest.mock import MagicMock, patch

import pytest
from pydantic import ValidationError

from sheets.client import SheetsClient
from sheets.config import Settings


def _settings(**overrides) -> Settings:
    # .env を読まず、渡した値だけで作る
    return Settings(_env_file=None, spreadsheet_id="sheet123", **overrides)


def test_settings_accepts_json_only():
    assert _settings(google_service_account_json='{"type": "service_account"}').spreadsheet_id == "sheet123"


def test_settings_accepts_file_only():
    assert _settings(google_service_account_file="/tmp/key.json").spreadsheet_id == "sheet123"


def test_settings_requires_json_or_file():
    with pytest.raises(ValidationError, match="GOOGLE_SERVICE_ACCOUNT_JSON"):
        _settings()


def test_from_settings_prefers_json_over_file():
    info = {"type": "service_account", "client_email": "x@example.invalid"}
    settings = _settings(google_service_account_json=json.dumps(info), google_service_account_file="/tmp/key.json")
    with (
        patch("sheets.client.Credentials") as credentials,
        patch("sheets.client.build", return_value=MagicMock()) as build,
    ):
        SheetsClient.from_settings(settings)

    credentials.from_service_account_info.assert_called_once()
    assert credentials.from_service_account_info.call_args.args[0] == info
    credentials.from_service_account_file.assert_not_called()
    build.assert_called_once()


def test_from_settings_uses_file_when_no_json():
    settings = _settings(google_service_account_file="/tmp/key.json")
    with (
        patch("sheets.client.Credentials") as credentials,
        patch("sheets.client.build", return_value=MagicMock()),
    ):
        SheetsClient.from_settings(settings)

    credentials.from_service_account_file.assert_called_once()
    credentials.from_service_account_info.assert_not_called()
