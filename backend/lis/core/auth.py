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
PERAN_MFA = ("ADMIN", "DOKTER_PK")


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
    if not request.url.path.startswith("/api/v1/auth/"):
        if user.wajib_ganti_password:
            raise Ditolak("WAJIB_GANTI_PASSWORD", "Ganti password terlebih dahulu.")
        if await wajib_mfa(db, user) and not user.totp_aktif:
            raise Ditolak("WAJIB_MFA", "Aktifkan verifikasi dua langkah terlebih dahulu.")
    return user


async def wajib_mfa(db: AsyncSession, user: User) -> bool:
    """ADMIN dan DOKTER_PK wajib MFA bila pengaturan wajib_mfa = 1 (temuan audit T10)."""
    if user.peran not in PERAN_MFA:
        return False
    from lis.api.pengaturan import angka

    return await angka(db, "wajib_mfa") == 1


async def pengguna_dari(db: AsyncSession, user: User):
    from lis.schemas.auth import Pengguna

    return Pengguna(id=user.id, username=user.username, nama=user.nama, peran=user.peran,
                    wajib_ganti_password=user.wajib_ganti_password,
                    alasan_ganti_password=(("KEDALUWARSA" if await password_kedaluwarsa(db, user) else "AWAL")
                                           if user.wajib_ganti_password else None),
                    mfa_aktif=user.totp_aktif, wajib_mfa=await wajib_mfa(db, user))


async def password_kedaluwarsa(db: AsyncSession, user: User) -> bool:
    from lis.api.pengaturan import angka

    hari = await angka(db, "masa_berlaku_password_hari")
    return hari > 0 and user.password_diganti_at < datetime.now(UTC) - timedelta(days=hari)


def butuh_peran(*kode: str):
    async def _cek(user: User = Depends(pengguna_aktif)) -> User:
        if user.peran not in kode:
            raise Ditolak("PERAN_DITOLAK", "Peran Anda tidak boleh melakukan ini.")
        return user

    return _cek
