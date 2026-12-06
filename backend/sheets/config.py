from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    spreadsheet_id: str
    # サービスアカウント鍵の渡し方は2通り。どちらか一方があればよい。
    # - GOOGLE_SERVICE_ACCOUNT_JSON: 鍵の中身(JSON 全体の文字列)。Vercel など、ファイルを置けない
    #   サーバーレス環境ではこちらを使う。両方あるときはこちらを優先する
    # - GOOGLE_SERVICE_ACCOUNT_FILE: 鍵ファイルのパス。ローカル開発用
    google_service_account_json: str | None = None
    google_service_account_file: str | None = None

    @model_validator(mode="after")
    def _require_service_account(self) -> "Settings":
        if not self.google_service_account_json and not self.google_service_account_file:
            raise ValueError(
                "GOOGLE_SERVICE_ACCOUNT_JSON か GOOGLE_SERVICE_ACCOUNT_FILE のどちらかを設定してください"
            )
        return self
