from datetime import date, datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.auth import butuh_peran
from lis.core.db import get_db
from lis.models import AuditLog, User
from lis.services.order import rentang_hari

router = APIRouter(prefix="/audit", tags=["audit"])


class BarisAudit(BaseModel):
    id: int
    waktu: datetime
    user_id: int | None
    user_nama: str | None
    aksi: str
    tabel: str | None
    ref_id: int | None
    detail: dict | None
    ip_address: str | None


class Integritas(BaseModel):
    jumlah: int
    utuh: bool
    rusak_pada: int | None
    hash_terakhir: str | None


class HalamanAudit(BaseModel):
    total: int
    data: list[BarisAudit]


@router.get("", response_model=HalamanAudit)
async def daftar(dari: date | None = None, sampai: date | None = None, aksi: str | None = None,
                 user_id: int | None = None, halaman: int = Query(1, ge=1), per: int = Query(50, ge=1, le=200),
                 db: AsyncSession = Depends(get_db), _=Depends(butuh_peran("ADMIN"))):
    syarat = []
    if dari:
        syarat.append(AuditLog.waktu >= rentang_hari(dari)[0])
    if sampai:
        syarat.append(AuditLog.waktu < rentang_hari(sampai)[1])
    if aksi:
        syarat.append(AuditLog.aksi == aksi)
    if user_id:
        syarat.append(AuditLog.user_id == user_id)
    total = (await db.execute(select(func.count()).select_from(AuditLog).where(*syarat))).scalar()
    rows = await db.execute(
        select(AuditLog, User.nama).outerjoin(User, User.id == AuditLog.user_id).where(*syarat)
        .order_by(AuditLog.waktu.desc(), AuditLog.id.desc()).offset((halaman - 1) * per).limit(per)
    )
    return HalamanAudit(total=total, data=[
        BarisAudit(id=a.id, waktu=a.waktu, user_id=a.user_id, user_nama=n, aksi=a.aksi, tabel=a.tabel, ref_id=a.ref_id,
                   detail=a.detail, ip_address=a.ip_address) for a, n in rows])


@router.get("/integritas", response_model=Integritas)
async def integritas(db: AsyncSession = Depends(get_db), _=Depends(butuh_peran("ADMIN"))):
    """Periksa rantai hash audit_log. Catat hash_terakhir di luar server (mis. buku log backup)."""
    from lis.services.audit_integritas import periksa

    return await periksa(db)
