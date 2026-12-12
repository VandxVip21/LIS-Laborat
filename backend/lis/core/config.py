from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://lis:devpass@127.0.0.1:5434/lis"
    secret_key: str = "ganti-saya"
    cors_origins: list[str] = []
    tz_tampilan: str = "Asia/Jakarta"
    sesi_idle_jam: int = 8
    cookie_secure: bool = False
    frontend_dist: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
