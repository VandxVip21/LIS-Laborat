from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from lis.schemas.order import SpesimenBaca

ALASAN_TOLAK = ("HEMOLISIS", "LIPEMIK", "VOLUME_KURANG", "LABEL_SALAH", "LEWAT_STABILITAS", "LAINNYA")


class Scan(BaseModel):
    barcode: str = Field(min_length=1, max_length=60)


class Terima(Scan):
    konfirmasi_stabilitas: bool = False  # sampel lewat batas stabilitas tetap diterima (dicatat di audit)


class Tolak(Scan):
    alasan: Literal["HEMOLISIS", "LIPEMIK", "VOLUME_KURANG", "LABEL_SALAH", "LEWAT_STABILITAS", "LAINNYA"]
    keterangan: str | None = Field(None, max_length=80)

    @model_validator(mode="after")
    def _keterangan_untuk_lainnya(self):
        if self.alasan == "LAINNYA" and not (self.keterangan or "").strip():
            raise ValueError("isi keterangan untuk alasan lainnya")
        return self


class SpesimenInfo(SpesimenBaca):
    order_id: int
    no_lab: str
    order_status: str
    prioritas: str
    pasien_nama: str
    no_rm: str
    jk: str
    tgl_lahir: date


class HasilScan(BaseModel):
    spesimen: SpesimenInfo
    pengganti: SpesimenInfo | None = None


class OrderSampling(BaseModel):
    id: int
    no_lab: str
    status: str
    prioritas: str
    tgl_order: datetime
    pasien_nama: str
    no_rm: str
    unit_nama: str | None
    spesimen: list[SpesimenBaca]


class Simpan(Scan):
    lokasi: str = Field(min_length=1, max_length=60)


class SpesimenSimpanan(BaseModel):
    barcode: str
    tipe_nama: str
    no_lab: str
    order_status: str
    pasien_nama: str
    lokasi_simpan: str
    waktu_terima: datetime | None
    waktu_simpan: datetime
    boleh_dimusnahkan_mulai: datetime | None
    boleh_dimusnahkan: bool
