from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.auth import butuh_peran
from lis.core.db import get_db
from lis.services import laporan as svc

router = APIRouter(prefix="/laporan", tags=["laporan"])
lab = butuh_peran("ADMIN", "ANALIS", "DOKTER_PK")  # KOORDINATOR ikut lewat warisan ANALIS
manajemen = butuh_peran("ADMIN", "DOKTER_PK", "KOORDINATOR")


@router.get("/dashboard")
async def dashboard(db: AsyncSession = Depends(get_db), _=Depends(lab)):
    return await svc.dashboard(db)


@router.get("/tat")
async def tat(dari: date, sampai: date, db: AsyncSession = Depends(get_db), _=Depends(manajemen)):
    return await svc.tat(db, dari, sampai)


@router.get("/manajemen")
async def laporan_manajemen(dari: date, sampai: date, db: AsyncSession = Depends(get_db), _=Depends(manajemen)):
    return await svc.manajemen(db, dari, sampai)
