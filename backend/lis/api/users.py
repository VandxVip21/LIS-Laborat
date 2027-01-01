from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran
from lis.core.db import get_db
from lis.core.errors import NO_WA_DIPAKAI, AturanDilanggar, TidakDitemukan, TidakValid
from lis.core.security import cek_kekuatan, hash_password
from lis.core.telepon import normalkan_no_wa, samarkan_no_wa
from lis.models import Role, Sesi, User
from lis.schemas.master import UserBaca, UserBuat, UserUbah

router = APIRouter(prefix="/users", tags=["users"])
admin = butuh_peran("ADMIN")

PERAN_WA = "DOKTER_PK"  # hanya akun ini yang menyimpan nomor WhatsApp


async def _role_id(db: AsyncSession, kode: str) -> int:
    return (await db.execute(select(Role.id).where(Role.kode == kode))).scalar_one()


def _no_wa_untuk_peran(no_wa: str | None, peran: str) -> str | None:
    """Nomor yang sudah dinormalkan, ditolak bila akunnya bukan DOKTER_PK (kosong selalu boleh)."""
    if no_wa is not None and peran != PERAN_WA:
        raise TidakValid("NO_WA_KHUSUS_DOKTER_PK",
                         "No. HP WhatsApp hanya untuk akun Dokter PK. Kosongkan isian ini untuk peran lain.")
    return no_wa


async def _pastikan_no_wa_unik(db: AsyncSession, no_wa: str | None, kecuali_id: int | None = None) -> None:
    """Pemeriksaan awal agar galatnya jelas; bentrok yang tetap lolos ditolak indeks uq_users_no_wa."""
    if no_wa is None:
        return
    q = select(User.id).where(User.no_wa == no_wa)
    if kecuali_id is not None:
        q = q.where(User.id != kecuali_id)
    if (await db.execute(q.limit(1))).first() is not None:
        raise AturanDilanggar(*NO_WA_DIPAKAI)


def _detail_audit(id: int, no_wa_lama: str | None, no_wa_baru: str | None, sebab: str | None = None) -> dict:
    """Perubahan nomor WhatsApp ikut dicatat, tersamar: audit_log tidak bisa diubah atau dihapus."""
    detail: dict = {"entitas": "user", "id": id}
    if no_wa_lama != no_wa_baru:
        detail["no_wa"] = {"lama": samarkan_no_wa(no_wa_lama), "baru": samarkan_no_wa(no_wa_baru)}
        if sebab:
            detail["no_wa"]["sebab"] = sebab
    return detail


@router.get("", response_model=list[UserBaca])
async def daftar(db: AsyncSession = Depends(get_db), _=Depends(admin)):
    return (await db.execute(select(User).order_by(User.nama))).scalars().all()


@router.post("", response_model=UserBaca, status_code=201)
async def buat(data: UserBuat, db: AsyncSession = Depends(get_db), u: User = Depends(admin)):
    cek_kekuatan(data.password, data.username)
    no_wa = _no_wa_untuk_peran(normalkan_no_wa(data.no_wa), data.peran)
    await _pastikan_no_wa_unik(db, no_wa)
    baru = User(username=data.username, nama=data.nama, no_sip=data.no_sip, no_wa=no_wa,
                role_id=await _role_id(db, data.peran), password_hash=hash_password(data.password),
                wajib_ganti_password=True)
    db.add(baru)
    await db.flush()
    await catat_audit(db, u.id, "UBAH_MASTER", "users", baru.id, _detail_audit(baru.id, None, no_wa))
    await db.commit()
    await db.refresh(baru)
    return baru


@router.put("/{id}", response_model=UserBaca)
async def ubah(id: int, data: UserUbah, db: AsyncSession = Depends(get_db), u: User = Depends(admin)):
    target = await db.get(User, id)
    if target is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "User tidak ditemukan.")
    d = data.model_dump(exclude_unset=True)
    no_wa_lama, sebab = target.no_wa, None
    peran_baru = d.get("peran") or target.peran
    # Semua pemeriksaan nomor (422/409) selesai sebelum ada yang diubah.
    if "no_wa" in d:
        d["no_wa"] = _no_wa_untuk_peran(normalkan_no_wa(d["no_wa"]), peran_baru)
        await _pastikan_no_wa_unik(db, d["no_wa"], kecuali_id=id)
    if peran_baru != PERAN_WA and target.no_wa is not None:
        d["no_wa"], sebab = None, "PERAN_BUKAN_DOKTER_PK"  # peran diganti dari DOKTER_PK: nomornya dilepas
    if "peran" in d:
        target.role_id = await _role_id(db, d.pop("peran"))
    if "password" in d:
        cek_kekuatan(d["password"], target.username)
        target.password_hash = hash_password(d.pop("password"))
        target.wajib_ganti_password = True
        await db.execute(delete(Sesi).where(Sesi.user_id == id))
    if d.get("aktif") is True and not target.aktif:
        target.aktif_sejak = datetime.now(timezone.utc)  # patokan baru untuk penonaktifan otomatis
    for k, v in d.items():
        setattr(target, k, v)
    if d.get("aktif") is False:
        await db.execute(delete(Sesi).where(Sesi.user_id == id))
    await catat_audit(db, u.id, "UBAH_MASTER", "users", id, _detail_audit(id, no_wa_lama, target.no_wa, sebab))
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
