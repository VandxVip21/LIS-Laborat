from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran, ip_dari
from lis.core.db import get_db
from lis.models import LabOrder, User
from lis.schemas.hasil import (
    DaftarHasil, HasilBaris, Kembalikan, Koreksi, LaporKritis, OrderKerja, Peringatan, Revisi, RiwayatHasil,
    SampaikanRevisi, SimpanHasil, Tahap,
)
from lis.services import hasil as svc

router = APIRouter(prefix="/hasil", tags=["hasil"])
pembaca = butuh_peran("ADMIN", "ANALIS", "DOKTER_PK")
penginput = butuh_peran("ANALIS", "DOKTER_PK")


@router.get("/daftar", response_model=list[OrderKerja])
async def daftar(tahap: Tahap, db: AsyncSession = Depends(get_db), _=Depends(pembaca)):
    return await svc.daftar_kerja(db, tahap)


@router.get("/peringatan", response_model=Peringatan)
async def peringatan(db: AsyncSession = Depends(get_db), _=Depends(pembaca)):
    return await svc.peringatan(db)


@router.get("/revisi", response_model=list[Revisi])
async def revisi(db: AsyncSession = Depends(get_db), _=Depends(pembaca)):
    """Koreksi hasil yang belum dicatat tersampaikan ke dokter/ruangan pengirim."""
    return await svc.daftar_revisi(db)


@router.post("/revisi/{id}/sampaikan", status_code=200)
async def sampaikan(id: int, data: SampaikanRevisi, db: AsyncSession = Depends(get_db), u: User = Depends(pembaca)):
    await svc.sampaikan_revisi(db, id, data, u)
    await db.commit()
    return {"ok": True}


@router.get("/order/{order_id}", response_model=list[HasilBaris])
async def baris(order_id: int, request: Request, db: AsyncSession = Depends(get_db), u: User = Depends(pembaca)):
    hasil = await svc.baris_hasil(db, order_id)
    o = await db.get(LabOrder, order_id)
    await catat_audit(db, u.id, "LIHAT_HASIL", "lab_order", order_id, {"no_lab": o.no_lab}, ip_dari(request))
    await db.commit()
    return hasil


@router.get("/{hasil_id}/riwayat", response_model=list[RiwayatHasil])
async def riwayat(hasil_id: int, db: AsyncSession = Depends(get_db), _=Depends(pembaca)):
    return await svc.daftar_riwayat(db, hasil_id)


@router.post("/order/{order_id}", response_model=list[HasilBaris])
async def simpan(order_id: int, data: SimpanHasil, db: AsyncSession = Depends(get_db), u: User = Depends(penginput)):
    await svc.simpan_hasil(db, order_id, data.entri, u)
    await db.commit()
    return await svc.baris_hasil(db, order_id)


verifikator = butuh_peran("ANALIS", "DOKTER_PK")
dokter = butuh_peran("DOKTER_PK")


async def _selesai(db: AsyncSession, order_id: int) -> list[HasilBaris]:
    await db.commit()
    return await svc.baris_hasil(db, order_id)


@router.post("/verifikasi", response_model=list[HasilBaris])
async def verifikasi(data: DaftarHasil, db: AsyncSession = Depends(get_db), u: User = Depends(verifikator)):
    return await _selesai(db, await svc.verifikasi(db, data.hasil_ids, u, data.delta_ditinjau))


@router.post("/{hasil_id}/lapor-kritis", response_model=list[HasilBaris])
async def lapor_kritis(hasil_id: int, data: LaporKritis, db: AsyncSession = Depends(get_db),
                       u: User = Depends(verifikator)):
    return await _selesai(db, await svc.lapor_kritis(db, hasil_id, data, u))


@router.post("/validasi", response_model=list[HasilBaris])
async def validasi(data: DaftarHasil, db: AsyncSession = Depends(get_db), u: User = Depends(dokter)):
    return await _selesai(db, await svc.validasi(db, data.hasil_ids, u))


@router.post("/{hasil_id}/kembalikan", response_model=list[HasilBaris])
async def kembalikan(hasil_id: int, data: Kembalikan, db: AsyncSession = Depends(get_db), u: User = Depends(dokter)):
    return await _selesai(db, await svc.kembalikan(db, hasil_id, data.alasan, u))


@router.post("/{hasil_id}/koreksi", response_model=list[HasilBaris])
async def koreksi(hasil_id: int, data: Koreksi, db: AsyncSession = Depends(get_db), u: User = Depends(dokter)):
    return await _selesai(db, await svc.koreksi(db, hasil_id, data.nilai, data.alasan, data.lapor, u))
