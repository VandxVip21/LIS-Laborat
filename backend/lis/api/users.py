from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran
from lis.core.db import get_db
from lis.core.errors import TidakDitemukan
from lis.core.security import cek_kekuatan, hash_password
from lis.models import Role, Sesi, User
from lis.schemas.master import UserBaca, UserBuat, UserUbah

router = APIRouter(prefix="/users", tags=["users"])
admin = butuh_peran("ADMIN")


async def _role_id(db: AsyncSession, kode: str) -> int:
    return (await db.execute(select(Role.id).where(Role.kode == kode))).scalar_one()


@router.get("", response_model=list[UserBaca])
async def daftar(db: AsyncSession = Depends(get_db), _=Depends(admin)):
    return (await db.execute(select(User).order_by(User.nama))).scalars().all()


@router.post("", response_model=UserBaca, status_code=201)
async def buat(data: UserBuat, db: AsyncSession = Depends(get_db), u: User = Depends(admin)):
    cek_kekuatan(data.password, data.username)
    baru = User(username=data.username, nama=data.nama, no_sip=data.no_sip, role_id=await _role_id(db, data.peran),
                password_hash=hash_password(data.password), wajib_ganti_password=True)
    db.add(baru)
    await db.flush()
    await catat_audit(db, u.id, "UBAH_MASTER", "users", baru.id, {"entitas": "user", "id": baru.id})
    await db.commit()
    await db.refresh(baru)
    return baru


@router.put("/{id}", response_model=UserBaca)
async def ubah(id: int, data: UserUbah, db: AsyncSession = Depends(get_db), u: User = Depends(admin)):
    target = await db.get(User, id)
    if target is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "User tidak ditemukan.")
    d = data.model_dump(exclude_unset=True)
    if "peran" in d:
        target.role_id = await _role_id(db, d.pop("peran"))
    if "password" in d:
        cek_kekuatan(d["password"], target.username)
        target.password_hash = hash_password(d.pop("password"))
        target.wajib_ganti_password = True
        await db.execute(delete(Sesi).where(Sesi.user_id == id))
    for k, v in d.items():
        setattr(target, k, v)
    if d.get("aktif") is False:
        await db.execute(delete(Sesi).where(Sesi.user_id == id))
    await catat_audit(db, u.id, "UBAH_MASTER", "users", id, {"entitas": "user", "id": id})
    await db.commit()
    await db.refresh(target)
    return target


async def _target(db: AsyncSession, id: int) -> User:
    target = await db.get(User, id)
    if target is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "User tidak ditemukan.")
    return target


@router.post("/{id}/buka-kunci", response_model=UserBaca)
async def buka_kunci(id: int, db: AsyncSession = Depends(get_db), u: User = Depends(admin)):
    """Buka akun yang terkunci karena salah password berulang (mis. dikunci orang lain dengan sengaja)."""
    target = await _target(db, id)
    target.gagal_login, target.terkunci_sampai = 0, None
    await catat_audit(db, u.id, "BUKA_KUNCI", "users", id)
    await db.commit()
    await db.refresh(target)
    return target


@router.post("/{id}/reset-mfa", response_model=UserBaca)
async def reset_mfa(id: int, db: AsyncSession = Depends(get_db), u: User = Depends(admin)):
    """Hapus MFA (mis. HP hilang). Pengguna wajib mendaftarkan ulang saat masuk berikutnya; sesinya diakhiri."""
    target = await _target(db, id)
    target.totp_aktif, target.totp_rahasia, target.totp_langkah_terakhir = False, None, None
    await db.execute(delete(Sesi).where(Sesi.user_id == id))
    await catat_audit(db, u.id, "RESET_MFA", "users", id)
    await db.commit()
    await db.refresh(target)
    return target
