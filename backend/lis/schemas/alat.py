from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ProfilBaca(BaseModel):
    kode: str
    nama: str
    merk: str
    bidang: str
    protokol: str
    koneksi: str
    port: str
    dua_arah: bool
    catatan: str
    jumlah_kode: int


class StatusAlat(BaseModel):
    id: int
    nama: str
    merk: str | None
    profil: str | None
    profil_nama: str | None
    protokol: str
    koneksi: str
    host: str | None
    port: str | None
    bidirectional: bool
    ip_diizinkan: str | None = None
    aktif: bool
    status_koneksi: str | None
    status_ket: str | None
    status_waktu: datetime | None
    layanan_hidup: bool
    pesan_terakhir: datetime | None
    perlu_tindakan: int
    jumlah_mapping: int


class PesanRingkas(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    alat_id: int
    alat_nama: str
    arah: str
    barcode: str | None
    status_parse: str
    error_msg: str | None
    perlu_tindakan: bool
    waktu: datetime
    ditangani_at: datetime | None
    ditangani_oleh_nama: str | None
    catatan_tindakan: str | None


class PesanDetail(PesanRingkas):
    payload: str
    rincian: list | None


class Selesai(BaseModel):
    catatan: str = Field(max_length=255)

    @field_validator("catatan")
    @classmethod
    def _isi(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Tulis apa yang sudah dilakukan.")
        return v.strip()


class SaranBaris(BaseModel):
    kode_alat: str
    test_id: int
    test_kode: str
    faktor: Decimal


class SaranMapping(BaseModel):
    mapping: list[SaranBaris]
    tanpa_pemeriksaan: list[str]
