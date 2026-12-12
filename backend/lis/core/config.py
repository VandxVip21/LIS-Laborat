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


def periksa_produksi(s: Settings) -> None:
    """Temuan audit T4: COOKIE_SECURE=true menandai produksi (HTTPS). Tolak kunci dan password bawaan."""
    if not s.cookie_secure:
        return
    if s.secret_key in ("ganti-saya", "kunci-uji") or len(s.secret_key) < 32:
        raise RuntimeError("SECRET_KEY produksi harus acak, minimal 32 karakter. "
                           "Buat dengan: python -c 'import secrets; print(secrets.token_urlsafe(48))'")
    if ":devpass@" in s.database_url:
        raise RuntimeError("DATABASE_URL produksi masih memakai password pengembangan (devpass).")


@lru_cache
def get_settings() -> Settings:
    return Settings()
