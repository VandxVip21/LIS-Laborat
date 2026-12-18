from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class MaterialTulis(BaseModel):
    alat_id: int
    test_id: int
    nama_kontrol: str = Field(min_length=1, max_length=60)
    no_lot: str = Field(min_length=1, max_length=30)
    level: Literal["L1", "L2", "L3"]
    target_mean: Decimal
    target_sd: Decimal = Field(gt=0)
    tgl_expired: date | None = None
    aktif: bool = True


class MaterialBaca(MaterialTulis):
    model_config = ConfigDict(from_attributes=True)
    id: int
    test_kode: str
    test_nama: str
    alat_nama: str
    status_hari_ini: Literal["DITERIMA", "PERINGATAN", "DITOLAK"] | None


class QcInput(BaseModel):
    qc_material_id: int
    nilai: Decimal
    tindakan: str | None = Field(None, max_length=255)


class QcBaca(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    qc_material_id: int
    nilai: Decimal
    z_score: Decimal | None
    aturan_westgard: str | None
    status: str
    tindakan: str | None
    user_nama: str
    waktu: datetime


class HasilTerdampak(BaseModel):
    hasil_id: int
    order_id: int
    no_lab: str
    pasien_nama: str
    kode: str
    nilai: str | None
    flag: str | None
    status: str
    input_at: datetime | None
