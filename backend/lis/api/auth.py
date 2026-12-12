from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import COOKIE, BelumMasuk, ip_dari, pengguna_aktif
from lis.core.config import get_settings
from lis.core.db import get_db
from lis.core.errors import AturanDilanggar
from lis.core.security import buat_token, hash_password, hash_token, verify_password
from lis.models import Sesi, User
from lis.schemas.auth import GantiPassword, Masuk, Pengguna

router = APIRouter(prefix="/auth", tags=["auth"])

MAKS_GAGAL = 5
LAMA_KUNCI = timedelta(minutes=15)


@router.post("/masuk", response_model=Pengguna)
async def masuk(data: Masuk, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    sekarang = datetime.now(UTC)
    user = (await db.execute(select(User).where(User.username == data.username))).scalar_one_or_none()
    if user and user.terkunci_sampai and user.terkunci_sampai > sekarang:
        raise BelumMasuk("AKUN_TERKUNCI", "Akun terkunci karena terlalu banyak percobaan gagal. Coba lagi 15 menit lagi.")
    if user is None or not user.aktif or not verify_password(user.password_hash, data.password):
        if user is not None:
            user.gagal_login += 1
            if user.gagal_login >= MAKS_GAGAL:
                user.terkunci_sampai, user.gagal_login = sekarang + LAMA_KUNCI, 0
            await catat_audit(db, user.id, "GAGAL_MASUK", "users", user.id, ip=ip_dari(request))
            await db.commit()
        raise BelumMasuk("MASUK_GAGAL", "Username atau password salah.")
    user.gagal_login, user.terkunci_sampai, user.terakhir_login = 0, None, sekarang
    token, token_hash = buat_token()
    st = get_settings()
    db.add(Sesi(token_hash=token_hash, user_id=user.id, kedaluwarsa=sekarang + timedelta(hours=st.sesi_idle_jam),
                ip=ip_dari(request), user_agent=(request.headers.get("user-agent") or "")[:255]))
    await catat_audit(db, user.id, "MASUK", "users", user.id, ip=ip_dari(request))
    await db.commit()
    response.set_cookie(COOKIE, token, httponly=True, secure=st.cookie_secure, samesite="strict", path="/")
    return user


@router.post("/keluar", status_code=204)
async def keluar(request: Request, response: Response, user: User = Depends(pengguna_aktif),
                 db: AsyncSession = Depends(get_db)):
    await db.execute(delete(Sesi).where(Sesi.token_hash == hash_token(request.cookies[COOKIE])))
    await catat_audit(db, user.id, "KELUAR", "users", user.id, ip=ip_dari(request))
    await db.commit()
    response.delete_cookie(COOKIE, path="/")


@router.get("/saya", response_model=Pengguna)
async def saya(user: User = Depends(pengguna_aktif)):
    return user


@router.post("/ganti-password", status_code=204)
async def ganti_password(data: GantiPassword, user: User = Depends(pengguna_aktif),
                         db: AsyncSession = Depends(get_db)):
    if not verify_password(user.password_hash, data.lama):
        raise AturanDilanggar("PASSWORD_LAMA_SALAH", "Password lama salah.")
    user.password_hash = hash_password(data.baru)
    user.wajib_ganti_password = False
    await catat_audit(db, user.id, "GANTI_PASSWORD", "users", user.id)
    await db.commit()
