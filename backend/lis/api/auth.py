from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import COOKIE, BelumMasuk, ip_dari, password_kedaluwarsa, pengguna_aktif, pengguna_dari
from lis.core.config import get_settings
from lis.core.db import get_db
from lis.core.errors import AturanDilanggar, TidakValid
from lis.core.sandi import dekripsi, enkripsi
from lis.core.security import buat_token, cek_kekuatan, hash_password, hash_token, verify_password
from lis.core.totp import cocokkan, rahasia_baru, uri
from lis.models import PasswordRiwayat, Sesi, User
from lis.schemas.auth import GantiPassword, Masuk, MulaiMfa, Otp, Pengguna

router = APIRouter(prefix="/auth", tags=["auth"])

MAKS_GAGAL = 5
LAMA_KUNCI = timedelta(minutes=15)
RIWAYAT_PASSWORD = 5  # password baru tidak boleh sama dengan 5 password terakhir (termasuk yang sekarang)


@router.post("/masuk", response_model=Pengguna)
async def masuk(data: Masuk, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    sekarang = datetime.now(UTC)
    user = (await db.execute(select(User).where(User.username == data.username))).scalar_one_or_none()
    if user and user.terkunci_sampai and user.terkunci_sampai > sekarang:
        raise BelumMasuk("AKUN_TERKUNCI", "Akun terkunci karena terlalu banyak percobaan gagal. Coba lagi 15 menit lagi.")

    async def gagal(pesan: str = "Username atau password salah."):
        if user is not None:
            user.gagal_login += 1
            if user.gagal_login >= MAKS_GAGAL:
                user.terkunci_sampai, user.gagal_login = sekarang + LAMA_KUNCI, 0
            await catat_audit(db, user.id, "GAGAL_MASUK", "users", user.id, ip=ip_dari(request))
            await db.commit()
        raise BelumMasuk("MASUK_GAGAL", pesan)

    if user is None or not user.aktif or not verify_password(user.password_hash, data.password):
        await gagal()
    if user.totp_aktif:
        if not data.otp:
            raise BelumMasuk("OTP_DIPERLUKAN", "Masukkan kode 6 digit dari aplikasi autentikator.")
        langkah = cocokkan(dekripsi(user.totp_rahasia), data.otp, user.totp_langkah_terakhir)
        if langkah is None:
            await gagal("Kode verifikasi salah atau sudah dipakai.")
        user.totp_langkah_terakhir = langkah
    if await password_kedaluwarsa(db, user):
        user.wajib_ganti_password = True
    user.gagal_login, user.terkunci_sampai, user.terakhir_login = 0, None, sekarang
    token, token_hash = buat_token()
    st = get_settings()
    db.add(Sesi(token_hash=token_hash, user_id=user.id, kedaluwarsa=sekarang + timedelta(hours=st.sesi_idle_jam),
                ip=ip_dari(request), user_agent=(request.headers.get("user-agent") or "")[:255]))
    await catat_audit(db, user.id, "MASUK", "users", user.id, ip=ip_dari(request))
    await db.commit()
    response.set_cookie(COOKIE, token, httponly=True, secure=st.cookie_secure, samesite="strict", path="/")
    return await pengguna_dari(db, user)


@router.post("/keluar", status_code=204)
async def keluar(request: Request, response: Response, user: User = Depends(pengguna_aktif),
                 db: AsyncSession = Depends(get_db)):
    await db.execute(delete(Sesi).where(Sesi.token_hash == hash_token(request.cookies[COOKIE])))
    await catat_audit(db, user.id, "KELUAR", "users", user.id, ip=ip_dari(request))
    await db.commit()
    response.delete_cookie(COOKIE, path="/")


@router.get("/saya", response_model=Pengguna)
async def saya(user: User = Depends(pengguna_aktif), db: AsyncSession = Depends(get_db)):
    return await pengguna_dari(db, user)


@router.post("/ganti-password", status_code=204)
async def ganti_password(data: GantiPassword, user: User = Depends(pengguna_aktif),
                         db: AsyncSession = Depends(get_db)):
    if not verify_password(user.password_hash, data.lama):
        raise AturanDilanggar("PASSWORD_LAMA_SALAH", "Password lama salah.")
    cek_kekuatan(data.baru, user.username)
    lama = (await db.execute(select(PasswordRiwayat.password_hash).where(PasswordRiwayat.user_id == user.id)
                             .order_by(PasswordRiwayat.waktu.desc(), PasswordRiwayat.id.desc())
                             .limit(RIWAYAT_PASSWORD - 1))).scalars().all()
    if any(verify_password(h, data.baru) for h in [user.password_hash, *lama]):
        raise AturanDilanggar("PASSWORD_PERNAH_DIPAKAI",
                              f"Password ini pernah dipakai. Gunakan password yang berbeda dari {RIWAYAT_PASSWORD} password terakhir.")
    db.add(PasswordRiwayat(user_id=user.id, password_hash=user.password_hash))
    user.password_hash = hash_password(data.baru)
    user.wajib_ganti_password = False
    user.password_diganti_at = datetime.now(UTC)
    await catat_audit(db, user.id, "GANTI_PASSWORD", "users", user.id)
    await db.commit()


@router.post("/mfa/mulai", response_model=MulaiMfa)
async def mfa_mulai(user: User = Depends(pengguna_aktif), db: AsyncSession = Depends(get_db)):
    """Buat rahasia TOTP baru (belum aktif sampai dikonfirmasi dengan /mfa/aktifkan)."""
    if user.totp_aktif:
        raise AturanDilanggar("MFA_SUDAH_AKTIF", "Verifikasi dua langkah sudah aktif. Minta admin meresetnya bila ganti HP.")
    rahasia = rahasia_baru()
    user.totp_rahasia, user.totp_langkah_terakhir = enkripsi(rahasia), None
    from lis.api.pengaturan import semua

    penerbit = (await semua(db))["rs_nama"] or "LIS"
    await db.commit()
    return MulaiMfa(rahasia=rahasia, uri=uri(rahasia, user.username, f"LIS {penerbit}"))


@router.post("/mfa/aktifkan", response_model=Pengguna)
async def mfa_aktifkan(data: Otp, request: Request, user: User = Depends(pengguna_aktif),
                       db: AsyncSession = Depends(get_db)):
    if user.totp_aktif or not user.totp_rahasia:
        raise AturanDilanggar("MFA_BELUM_DIMULAI", "Mulai pengaturan verifikasi dua langkah dulu.")
    langkah = cocokkan(dekripsi(user.totp_rahasia), data.otp, None)
    if langkah is None:
        raise TidakValid("OTP_SALAH", "Kode tidak cocok. Periksa jam di HP, lalu masukkan kode yang sedang tampil.")
    user.totp_aktif, user.totp_langkah_terakhir = True, langkah
    await catat_audit(db, user.id, "MFA_AKTIF", "users", user.id, ip=ip_dari(request))
    await db.commit()
    return await pengguna_dari(db, user)
