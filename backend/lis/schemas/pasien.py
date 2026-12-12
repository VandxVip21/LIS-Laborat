from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator

from lis.core.waktu import hari_ini


class _PasienData(BaseModel):
    nik: str | None = Field(None, pattern=r"^\d{16}$")
    ihs_number: str | None = None
    nama: str = Field(min_length=1, max_length=100)
    jk: Literal["L", "P"]
    tgl_lahir: date
    alamat: str | None = Field(None, max_length=255)
    no_hp: str | None = Field(None, max_length=20)

    @field_validator("tgl_lahir")
    @classmethod
    def _bukan_masa_depan(cls, v: date) -> date:
        if v > hari_ini():
            raise ValueError("tanggal lahir tidak boleh di masa depan")
        return v

    @field_validator("nik", "ihs_number", "alamat", "no_hp", mode="before")
    @classmethod
    def _kosong_jadi_none(cls, v):
        return v or None


class PasienBaru(_PasienData):
    no_rm: str | None = Field(None, max_length=15)
    luar: bool = False

    @model_validator(mode="after")
    def _rm_atau_luar(self):
        if not self.no_rm and not self.luar:
            raise ValueError("isi No. RM, atau tandai sebagai pasien luar tanpa RM")
        if self.luar:
            self.no_rm = None
        return self


class PasienUbah(BaseModel):
    nik: str | None = Field(None, pattern=r"^\d{16}$")
    ihs_number: str | None = None
    nama: str | None = Field(None, min_length=1, max_length=100)
    jk: Literal["L", "P"] | None = None
    tgl_lahir: date | None = None
    alamat: str | None = None
    no_hp: str | None = None


class PasienBaca(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    no_rm: str
    nik: str | None
    ihs_number: str | None
    nama: str
    jk: str
    tgl_lahir: date
    alamat: str | None
    no_hp: str | None

    @computed_field
    @property
    def umur(self) -> str:
        from lis.services.pasien import umur_teks

        return umur_teks(self.tgl_lahir, hari_ini())
