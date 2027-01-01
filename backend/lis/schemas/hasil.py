from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class Sebelumnya(BaseModel):
    nilai: str | None
    flag: str | None
    waktu: datetime | None


class HasilBaris(BaseModel):
    id: int
    test_id: int
    kode: str
    nama: str
    kategori: str
    tipe_hasil: str
    pilihan: list[str]
    nilai: str | None
    flag: str | None
    satuan: str | None
    rujukan_teks: str | None
    metode: str | None
    status: str
    sumber: str
    catatan: str | None
    input_by_nama: str | None
    verified_by_nama: str | None
    validated_by_nama: str | None
    sebelumnya: Sebelumnya | None
    delta: bool = False  # selisih dengan hasil sebelumnya melebihi delta_persen (temuan T11)
    kritis_dilaporkan: bool
    revisi: int
    lewat_stabilitas: bool = False  # hasil diperiksa setelah batas stabilitas tabungnya lewat


class HasilInput(BaseModel):
    hasil_id: int
    nilai: str | None = Field(None, max_length=100)
    catatan: str | None = Field(None, max_length=255)
    alasan: str | None = Field(None, max_length=255)
    konfirmasi: bool = False  # nilai di luar batas mustahil memang benar


class SimpanHasil(BaseModel):
    entri: list[HasilInput] = Field(min_length=1)


class Jumlah(BaseModel):
    KOSONG: int = 0
    DRAFT: int = 0
    VERIFIKASI: int = 0
    VALIDASI: int = 0


class OrderKerja(BaseModel):
    id: int
    no_lab: str
    status: str
    prioritas: str
    tgl_order: datetime
    pasien_nama: str
    no_rm: str
    jumlah: Jumlah
    ada_kritis: bool
    kritis_belum_lapor: bool
    kritis_menit: int | None = None  # sejak nilai kritis pertama yang belum dilapor diisi
    kritis_terlambat: bool = False


Tahap = Literal["isi", "verifikasi", "validasi"]


class DaftarHasil(BaseModel):
    hasil_ids: list[int] = Field(min_length=1)
    delta_ditinjau: bool = False


class LaporKritis(BaseModel):
    dilaporkan_ke: str = Field(min_length=1, max_length=100)
    via: Literal["TELEPON", "WA", "LANGSUNG", "SISTEM"]
    read_back: bool = False
    waktu_lapor: datetime | None = None
    actions: list[str] | None = None
    receiver_role: str | None = Field(None, max_length=60)
    note: str | None = Field(None, max_length=500)


class Kembalikan(BaseModel):
    alasan: str = Field(min_length=1, max_length=255)


class Koreksi(BaseModel):
    nilai: str = Field(min_length=1, max_length=100)
    alasan: str = Field(min_length=1, max_length=255)
    lapor: LaporKritis | None = None


class RiwayatHasil(BaseModel):
    waktu: datetime
    nilai_lama: str | None
    nilai_baru: str | None
    status_lama: str | None
    status_baru: str | None
    alasan: str | None
    user_nama: str


class Revisi(BaseModel):
    id: int
    order_id: int
    no_lab: str
    pasien_nama: str
    dokter_pengirim: str | None
    unit: str | None
    kode: str
    nama: str
    nilai_lama: str | None
    nilai_baru: str | None
    alasan: str
    dikoreksi_oleh: str
    dikoreksi_at: datetime


class SampaikanRevisi(BaseModel):
    disampaikan_ke: str = Field(min_length=1, max_length=100)
    via: Literal["TELEPON", "WA", "LANGSUNG", "SISTEM", "CETAK_ULANG"]
    keterangan: str | None = Field(None, max_length=255)


class Peringatan(BaseModel):
    kritis_belum_lapor: int
    kritis_terlambat: int
    batas_menit: int
    revisi_belum_disampaikan: int
    pesan_alat_perlu_tindakan: int = 0
    layanan_alat_mati: bool = False  # ada alat aktif tetapi middleware tidak mengirim denyut
