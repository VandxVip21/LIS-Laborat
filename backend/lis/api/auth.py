from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import COOKIE, BelumMasuk, ip_dari, password_kedaluwarsa, pengguna_aktif, pengguna_dari
from lis.core.config import get_settings
from lis.core.db import get_db
from lis.core.errors import AturanDilanggar, TerlaluBanyak
from lis.core.security import buat_token, cek_kekuatan, hash_password, hash_token, verify_password
from lis.models import AuditLog, PasswordRiwayat, Sesi, User
from lis.schemas.auth import GantiPassword, Masuk, Pengguna

router = APIRouter(prefix="/auth", tags=["auth"])

MAKS_GAGAL = 5
LAMA_KUNCI = timedelta(minutes=15)
MAKS_GAGAL_IP = 20  # percobaan gagal dari satu alamat IP dalam LAMA_KUNCI, dari username mana pun
RIWAYAT_PASSWORD = 5  # password baru tidak boleh sama dengan 5 password terakhir (termasuk yang sekarang)


@router.post("/masuk", response_model=Pengguna)
async def masuk(data: Masuk, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    sekarang = datetime.now(timezone.utc)
    ip = ip_dari(request)
    if ip and (await db.execute(select(func.count()).select_from(AuditLog).where(
            AuditLog.aksi == "GAGAL_MASUK", AuditLog.ip_address == ip,
            AuditLog.waktu > sekarang - LAMA_KUNCI))).scalar() >= MAKS_GAGAL_IP:
        raise TerlaluBanyak("TERLALU_BANYAK_PERCOBAAN", "Terlalu banyak percobaan masuk yang gagal dari komputer ini. "
                            "Coba lagi 15 menit lagi, atau hubungi admin.")
    user = (await db.execute(select(User).where(User.username == data.username))).scalar_one_or_none()
    if user and user.terkunci_sampai and user.terkunci_sampai > sekarang:
        raise BelumMasuk("AKUN_TERKUNCI", "Akun terkunci karena terlalu banyak percobaan gagal. Coba lagi 15 menit lagi.")

    async def gagal(pesan: str = "Username atau password salah."):
        if user is not None:
            user.gagal_login += 1
            if user.gagal_login >= MAKS_GAGAL:
                user.terkunci_sampai, user.gagal_login = sekarang + LAMA_KUNCI, 0
            await catat_audit(db, user.id, "GAGAL_MASUK", "users", user.id, ip=ip)
        else:  # username tak dikenal tetap dicatat: dasar pembatasan per IP dan jejak tebak-tebakan akun
            await catat_audit(db, None, "GAGAL_MASUK", "users", None, {"username": data.username[:50]}, ip=ip)
        await db.commit()
        raise BelumMasuk("MASUK_GAGAL", pesan)

    if user is None or not user.aktif or not verify_password(user.password_hash, data.password):
        await gagal()
    from lis.services.akun import batas_waktu, kedaluwarsa, nonaktifkan

    if await kedaluwarsa(db, user):  # dicek setelah password benar: tidak membocorkan status akun ke penebak
        hari, _ = await batas_waktu(db)
        await nonaktifkan(db, user, hari)
        await db.commit()
        raise BelumMasuk("AKUN_NONAKTIF_OTOMATIS", f"Akun dinonaktifkan otomatis karena tidak dipakai lebih dari {hari} "
                         "hari. Hubungi admin untuk mengaktifkannya lagi.")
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
async def ganti_password(data: GantiPassword, request: Request, user: User = Depends(pengguna_aktif),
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
    user.password_diganti_at = datetime.now(timezone.utc)
    # Sesi lain (komputer lain) diakhiri: password lama yang bocor tidak bisa dipakai lagi lewat sesi yang masih terbuka.
    await db.execute(delete(Sesi).where(Sesi.user_id == user.id, Sesi.token_hash != hash_token(request.cookies[COOKIE])))
    await catat_audit(db, user.id, "GANTI_PASSWORD", "users", user.id)
    await db.commit()

