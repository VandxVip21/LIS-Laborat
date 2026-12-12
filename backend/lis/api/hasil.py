from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.auth import butuh_peran
from lis.core.db import get_db
from lis.models import User
from lis.schemas.hasil import HasilBaris, OrderKerja, SimpanHasil, Tahap
from lis.services import hasil as svc

router = APIRouter(prefix="/hasil", tags=["hasil"])
pembaca = butuh_peran("ADMIN", "ANALIS", "DOKTER_PK")
penginput = butuh_peran("ANALIS", "DOKTER_PK")


@router.get("/daftar", response_model=list[OrderKerja])
async def daftar(tahap: Tahap, db: AsyncSession = Depends(get_db), _=Depends(pembaca)):
    return await svc.daftar_kerja(db, tahap)


@router.get("/order/{order_id}", response_model=list[HasilBaris])
async def baris(order_id: int, db: AsyncSession = Depends(get_db), _=Depends(pembaca)):
    return await svc.baris_hasil(db, order_id)


@router.post("/order/{order_id}", response_model=list[HasilBaris])
async def simpan(order_id: int, data: SimpanHasil, db: AsyncSession = Depends(get_db), u: User = Depends(penginput)):
    await svc.simpan_hasil(db, order_id, data.entri, u)
    await db.commit()
    return await svc.baris_hasil(db, order_id)
