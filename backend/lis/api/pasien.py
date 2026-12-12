from fastapi import APIRouter, Depends
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran, pengguna_aktif
from lis.core.db import get_db
from lis.core.errors import TidakDitemukan
from lis.models import Pasien, User
from lis.schemas.pasien import PasienBaca, PasienBaru, PasienUbah
from lis.services.pasien import daftar_pasien

router = APIRouter(prefix="/pasien", tags=["pasien"])
registrasi = butuh_peran("ADMIN", "SAMPLING", "ANALIS", "KASIR")


@router.get("", response_model=list[PasienBaca])
async def cari(q: str = "", db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    q = q.strip()
    if not q:
        return []
    stmt = (select(Pasien).where(or_(Pasien.no_rm == q, Pasien.nik == q, Pasien.nama.ilike(f"%{q}%")))
            .order_by(Pasien.nama).limit(20))
    return (await db.execute(stmt)).scalars().all()


@router.get("/{id}", response_model=PasienBaca)
async def ambil(id: int, db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    p = await db.get(Pasien, id)
    if p is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Pasien tidak ditemukan.")
    return p


@router.post("", response_model=PasienBaca, status_code=201)
async def buat(data: PasienBaru, db: AsyncSession = Depends(get_db), u: User = Depends(registrasi)):
    p = await daftar_pasien(db, data, u)
    await db.commit()
    return p


@router.put("/{id}", response_model=PasienBaca)
async def ubah(id: int, data: PasienUbah, db: AsyncSession = Depends(get_db), u: User = Depends(registrasi)):
    p = await ambil(id, db)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    await catat_audit(db, u.id, "UBAH_PASIEN", "pasien", id)
    await db.commit()
    await db.refresh(p)
    return p
