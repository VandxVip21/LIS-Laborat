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
    wa_gateway_url: str = "http://157.20.97.106:3333/api/v1"
    wa_api_key: str = "mwa_89d1a862ada42fafe343128e367fa6007ee8e1ea5bce6ee7ac30f43b06e18427"
    wa_profile_id: str = "66c86d2b-e632-433a-8ddd-e941dc634ef1"
    wa_nomor_dokter: str = "089660688594"

    def nomor_dokter_e164(self) -> str:
        """Normalisasi nomor ke format E.164 (089660688594 -> 628966068594)."""
        n = (self.wa_nomor_dokter or "").strip()
        if n.startswith("0") and n.isdigit() and len(n) == 12:
            return "62" + n[1:]
        return n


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
