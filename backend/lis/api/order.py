from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.auth import butuh_peran, pengguna_aktif
from lis.core.db import get_db
from lis.models import User
from lis.schemas.order import Alasan, OrderBaru, OrderDetail, OrderRingkas
from lis.services import order as svc

router = APIRouter(prefix="/order", tags=["order"])
registrasi = butuh_peran("ADMIN", "SAMPLING", "ANALIS", "KASIR")
pembatal = butuh_peran("ADMIN", "SAMPLING")
kasir = butuh_peran("ADMIN", "KASIR")


@router.get("", response_model=list[OrderRingkas])
async def daftar(tanggal: date | None = None, status: str | None = None, prioritas: str | None = None,
                 unit_id: int | None = None, q: str | None = None, db: AsyncSession = Depends(get_db),
                 _=Depends(pengguna_aktif)):
    return await svc.daftar_order(db, tanggal, status, prioritas, unit_id, q)


@router.get("/{id}", response_model=OrderDetail)
async def detail(id: int, db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    return await svc.muat_detail(db, id)


@router.post("", response_model=OrderDetail, status_code=201)
async def buat(data: OrderBaru, db: AsyncSession = Depends(get_db), u: User = Depends(registrasi)):
    o = await svc.buat_order(db, data, u)
    await db.commit()
    return await svc.muat_detail(db, o.id)


@router.post("/{id}/batal", response_model=OrderDetail)
async def batal(id: int, data: Alasan, db: AsyncSession = Depends(get_db), u: User = Depends(pembatal)):
    await svc.batal_order(db, id, data.alasan, u)
    await db.commit()
    return await svc.muat_detail(db, id)


@router.post("/{id}/lunas", response_model=OrderDetail)
async def lunas(id: int, db: AsyncSession = Depends(get_db), u: User = Depends(kasir)):
    await svc.tandai_lunas(db, id, u)
    await db.commit()
    return await svc.muat_detail(db, id)


@router.post("/{id}/batal-lunas", response_model=OrderDetail)
async def batal_lunas(id: int, data: Alasan, db: AsyncSession = Depends(get_db), u: User = Depends(kasir)):
    await svc.batal_lunas(db, id, data.alasan, u)
    await db.commit()
    return await svc.muat_detail(db, id)


@router.post("/item/{item_id}/batal", response_model=OrderDetail)
async def batal_item(item_id: int, data: Alasan, db: AsyncSession = Depends(get_db), u: User = Depends(pembatal)):
    o = await svc.batal_item(db, item_id, data.alasan, u)
    await db.commit()
    return await svc.muat_detail(db, o.id)
