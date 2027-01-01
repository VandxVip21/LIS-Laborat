from datetime import datetime, timedelta, timezone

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
    sekarang = datetime.now(timezone.utc)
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
    if not request.url.path.startswith("/api/v1/auth/") and user.wajib_ganti_password:
        raise Ditolak("WAJIB_GANTI_PASSWORD", "Ganti password terlebih dahulu.")
    return user


async def pengguna_dari(db: AsyncSession, user: User):
    from lis.schemas.auth import Pengguna

    return Pengguna(id=user.id, username=user.username, nama=user.nama, peran=user.peran,
                    wajib_ganti_password=user.wajib_ganti_password, no_wa=user.no_wa,
                    alasan_ganti_password=(("KEDALUWARSA" if await password_kedaluwarsa(db, user) else "AWAL")
                                           if user.wajib_ganti_password else None))


async def password_kedaluwarsa(db: AsyncSession, user: User) -> bool:
    from lis.api.pengaturan import angka

    hari = await angka(db, "masa_berlaku_password_hari")
    return hari > 0 and user.password_diganti_at < datetime.now(timezone.utc) - timedelta(days=hari)


# KOORDINATOR (kepala ruang lab) memegang semua hak ANALIS ditambah fitur kepala ruang inventory.
WARISAN = {"ANALIS": ("KOORDINATOR",)}


def peran_boleh(peran: str, *kode: str) -> bool:
    return peran in kode or any(peran in WARISAN.get(k, ()) for k in kode)


def butuh_peran(*kode: str):
    async def _cek(user: User = Depends(pengguna_aktif)) -> User:
        if not peran_boleh(user.peran, *kode):
            raise Ditolak("PERAN_DITOLAK", "Peran Anda tidak boleh melakukan ini.")
        return user

    return _cek
