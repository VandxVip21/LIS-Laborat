from datetime import date, datetime

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.api.pengaturan import semua as pengaturan
from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran, ip_dari
from lis.core.db import get_db
from lis.core.errors import AturanDilanggar
from lis.models import Hasil, User
from lis.schemas.order import OrderDetail
from lis.services.hasil import baris_hasil
from lis.services.order import muat_detail

router = APIRouter(prefix="/cetak", tags=["cetak"])
pencetak_label = butuh_peran("ADMIN", "SAMPLING", "ANALIS")
semua_peran = butuh_peran("ADMIN", "SAMPLING", "ANALIS", "DOKTER_PK", "KASIR")


class Label(BaseModel):
    barcode: str
    no_lab: str
    nama: str
    no_rm: str
    tgl_lahir: date
    jk: str
    tipe_nama: str
    warna_tabung: str | None
    cito: bool


class CetakLabel(BaseModel):
    label_lebar_mm: int
    label_tinggi_mm: int
    label: list[Label]


class BarisCetak(BaseModel):
    kode: str
    nama: str
    nilai: str | None
    flag: str | None
    satuan: str | None
    rujukan_teks: str | None
    metode: str | None
    catatan: str | None
    revisi: int


class KategoriCetak(BaseModel):
    nama: str
    baris: list[BarisCetak]


class Validator(BaseModel):
    nama: str
    no_sip: str | None
    waktu: datetime


class Dokumen(BaseModel):
    kode: str
    diterbitkan: datetime


class CetakHasil(BaseModel):
    dokumen: Dokumen | None
    pengaturan: dict[str, str]
    order: OrderDetail
    sementara: bool
    kategori: list[KategoriCetak]
    validator: Validator


@router.get("/label/{order_id}", response_model=CetakLabel)
async def label(order_id: int, request: Request, db: AsyncSession = Depends(get_db), u: User = Depends(pencetak_label)):
    o = await muat_detail(db, order_id)
    p = await pengaturan(db)
    await catat_audit(db, u.id, "CETAK_LABEL", "lab_order", o.id, {"no_lab": o.no_lab}, ip_dari(request))
    await db.commit()
    return CetakLabel(
        label_lebar_mm=int(p["label_lebar_mm"]), label_tinggi_mm=int(p["label_tinggi_mm"]),
        label=[Label(barcode=s.barcode, no_lab=o.no_lab, nama=o.pasien.nama, no_rm=o.pasien.no_rm,
                     tgl_lahir=o.pasien.tgl_lahir, jk=o.pasien.jk, tipe_nama=s.tipe_nama, warna_tabung=s.warna_tabung,
                     cito=o.prioritas == "CITO")
               for s in o.spesimen if s.status != "DITOLAK"],
    )


@router.get("/hasil/{order_id}", response_model=CetakHasil)
async def hasil(order_id: int, request: Request, db: AsyncSession = Depends(get_db), u: User = Depends(semua_peran)):
    o = await muat_detail(db, order_id)
    if u.peran == "KASIR" and o.lunas_at is None:  # UU PDP: kasir menyerahkan hasil hanya untuk order yang lunas
        raise AturanDilanggar("BELUM_LUNAS", f"Order {o.no_lab} belum ditandai lunas. Tandai lunas dulu di detail order "
                              "sebelum mencetak hasil.")
    baris = await baris_hasil(db, order_id)
    valid = [b for b in baris if b.status == "VALIDASI"]
    if not valid:
        raise AturanDilanggar("BELUM_ADA_HASIL_VALID", "Belum ada hasil yang divalidasi dokter untuk order ini.")
    kategori: dict[str, list[BarisCetak]] = {}
    for b in valid:
        kategori.setdefault(b.kategori, []).append(BarisCetak(**b.model_dump(include=set(BarisCetak.model_fields))))
    terakhir = (await db.execute(
        select(User, Hasil.validated_at).join(Hasil, Hasil.validated_by == User.id)
        .where(Hasil.order_id == order_id, Hasil.status == "VALIDASI")
        .order_by(Hasil.validated_at.desc()).limit(1)
    )).one()
    from lis.services.dokumen import terbitkan

    dok = await terbitkan(db, order_id, u)
    await catat_audit(db, u.id, "CETAK_HASIL", "lab_order", o.id,
                      {"no_lab": o.no_lab, **({"dokumen": dok.kode[:8]} if dok else {})}, ip_dari(request))
    await db.commit()
    return CetakHasil(
        dokumen=Dokumen(kode=dok.kode, diterbitkan=dok.dibuat_at) if dok else None,
        pengaturan=await pengaturan(db), order=o, sementara=len(valid) < len(baris),
        kategori=[KategoriCetak(nama=k, baris=v) for k, v in kategori.items()],
        validator=Validator(nama=terakhir[0].nama, no_sip=terakhir[0].no_sip, waktu=terakhir[1]),
    )
