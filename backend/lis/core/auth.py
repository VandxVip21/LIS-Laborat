from datetime import UTC, datetime, timedelta

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.config import get_settings
from lis.core.db import get_db
from lis.core.errors import AturanDilanggar, Ditolak
from lis.core.security import hash_token
from lis.models import Sesi, User

COOKIE = "lis_sesi"


class BelumMasuk(AturanDilanggar):
    status_code = 401


def ip_dari(request: Request) -> str | None:
    return request.client.host if request.client else None


async def pengguna_aktif(request: Request, db: AsyncSession = Depends(get_db)) -> User:
    token = request.cookies.get(COOKIE)
    if not token:
        raise BelumMasuk("BELUM_MASUK", "Silakan masuk terlebih dahulu.")
    sekarang = datetime.now(UTC)
    sesi = (await db.execute(select(Sesi).where(Sesi.token_hash == hash_token(token)))).scalar_one_or_none()
    if sesi is None or sesi.kedaluwarsa <= sekarang:
        raise BelumMasuk("SESI_HABIS", "Sesi sudah berakhir. Silakan masuk lagi.")
    user = await db.get(User, sesi.user_id)
    if user is None or not user.aktif:
        raise BelumMasuk("SESI_HABIS", "Akun tidak aktif.")
    # Permintaan latar (polling otomatis) tidak dihitung sebagai aktivitas pengguna.
    if request.headers.get("x-lis-latar") != "1":
        sesi.kedaluwarsa = sekarang + timedelta(hours=get_settings().sesi_idle_jam)
        await db.commit()
    if user.wajib_ganti_password and not request.url.path.startswith("/api/v1/auth/"):
        raise Ditolak("WAJIB_GANTI_PASSWORD", "Ganti password terlebih dahulu.")
    return user


def butuh_peran(*kode: str):
    async def _cek(user: User = Depends(pengguna_aktif)) -> User:
        if user.peran not in kode:
            raise Ditolak("PERAN_DITOLAK", "Peran Anda tidak boleh melakukan ini.")
        return user

    return _cek
