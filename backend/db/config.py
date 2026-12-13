from pydantic_settings import BaseSettings, SettingsConfigDict


class DbSettings(BaseSettings):
    """DATABASE_URL があるときだけ、アプリは Postgres を正として使う。無ければ従来どおり Sheets。
    切替も巻き戻しも、環境変数を足す/外すだけで済む。"""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str | None = None
