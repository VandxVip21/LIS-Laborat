from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.auth import butuh_peran, pengguna_aktif
from lis.core.db import get_db
from lis.models import User
from lis.schemas.spesimen import HasilScan, OrderSampling, Scan, Simpan, SpesimenInfo, SpesimenSimpanan, Terima, Tolak
from lis.services import spesimen as svc

router = APIRouter(tags=["spesimen"])
sampling = butuh_peran("ADMIN", "SAMPLING", "ANALIS")
lab = butuh_peran("ADMIN", "ANALIS")


@router.get("/sampling/daftar", response_model=list[OrderSampling])
async def daftar_sampling(db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    return await svc.daftar_sampling(db)


@router.get("/spesimen/penyimpanan", response_model=list[SpesimenSimpanan])
async def penyimpanan(jatuh_tempo: bool = False, db: AsyncSession = Depends(get_db), _=Depends(lab)):
    return await svc.daftar_simpanan(db, jatuh_tempo)


@router.post("/spesimen/simpan", response_model=HasilScan)
async def simpan(data: Simpan, db: AsyncSession = Depends(get_db), u: User = Depends(lab)):
    s = await svc.simpan(db, data.barcode, data.lokasi, u)
    await db.commit()
    return HasilScan(spesimen=await svc.info(db, s.barcode))


@router.post("/spesimen/musnahkan", response_model=HasilScan)
async def musnahkan(data: Scan, db: AsyncSession = Depends(get_db), u: User = Depends(lab)):
    s = await svc.musnahkan(db, data.barcode, u)
    await db.commit()
    return HasilScan(spesimen=await svc.info(db, s.barcode))


@router.get("/spesimen/{barcode}", response_model=SpesimenInfo)
async def info(barcode: str, db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    return await svc.info(db, barcode)


@router.post("/spesimen/ambil", response_model=HasilScan)
async def ambil(data: Scan, db: AsyncSession = Depends(get_db), u: User = Depends(sampling)):
    s = await svc.ambil(db, data.barcode, u)
    await db.commit()
    return HasilScan(spesimen=await svc.info(db, s.barcode))


@router.post("/spesimen/terima", response_model=HasilScan)
async def terima(data: Terima, db: AsyncSession = Depends(get_db), u: User = Depends(lab)):
    s = await svc.terima(db, data.barcode, u, data.konfirmasi_stabilitas)
    await db.commit()
    return HasilScan(spesimen=await svc.info(db, s.barcode))


@router.post("/spesimen/tolak", response_model=HasilScan)
async def tolak(data: Tolak, db: AsyncSession = Depends(get_db), u: User = Depends(lab)):
    alasan = data.alasan if data.alasan != "LAINNYA" else f"LAINNYA: {data.keterangan.strip()}"
    baru = await svc.tolak(db, data.barcode, alasan, u)
    await db.commit()
    return HasilScan(spesimen=await svc.info(db, data.barcode), pengganti=await svc.info(db, baru.barcode))
