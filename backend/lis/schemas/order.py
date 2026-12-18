from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from lis.schemas.pasien import PasienBaca


class OrderBaru(BaseModel):
    pasien_id: int
    test_ids: list[int] = Field(min_length=1)
    dokter_pengirim_id: int | None = None
    unit_id: int | None = None
    penjamin_id: int | None = None
    no_rawat: str | None = Field(None, max_length=20)
    prioritas: Literal["RUTIN", "CITO"] = "RUTIN"
    diagnosa_klinis: str | None = Field(None, max_length=255)
    sumber: Literal["MANUAL", "MCU", "RUJUKAN_LUAR"] = "MANUAL"
    catatan: str | None = None


class Alasan(BaseModel):
    alasan: str = Field(min_length=1, max_length=255)


class Ref(BaseModel):
    id: int
    nama: str


class ItemBaca(BaseModel):
    id: int
    test_id: int
    test_kode: str
    test_nama: str
    harga: Decimal
    status: str


class SpesimenBaca(BaseModel):
    id: int
    barcode: str
    tipe_kode: str
    tipe_nama: str
    warna_tabung: str | None
    status: str
    waktu_ambil: datetime | None
    waktu_terima: datetime | None
    alasan_tolak: str | None
    lokasi_simpan: str | None = None
    waktu_simpan: datetime | None = None
    waktu_musnah: datetime | None = None


class OrderDetail(BaseModel):
    id: int
    no_lab: str
    no_order: str
    no_rawat: str | None
    status: str
    prioritas: str
    sumber: str
    tgl_order: datetime
    tgl_selesai: datetime | None
    pasien: PasienBaca
    dokter: Ref | None
    unit: Ref | None
    penjamin: Ref | None
    diagnosa_klinis: str | None
    catatan: str | None
    alasan_batal: str | None
    lunas_at: datetime | None = None
    lunas_oleh: str | None = None
    total_harga: Decimal
    items: list[ItemBaca]
    spesimen: list[SpesimenBaca]


class OrderRingkas(BaseModel):
    id: int
    no_lab: str
    status: str
    prioritas: str
    tgl_order: datetime
    pasien_nama: str
    no_rm: str
    unit_nama: str | None
    pemeriksaan: str
    lunas: bool = False
