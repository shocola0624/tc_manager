from pydantic_settings import BaseSettings, SettingsConfigDict


class DbSettings(BaseSettings):
    """アプリの正は Postgres。DATABASE_URL が無ければ起動時にエラーにする(Sheets へは戻らない)。"""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
