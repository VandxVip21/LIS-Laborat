from typing import Literal

from pydantic import BaseModel, Field


class Masuk(BaseModel):
    username: str
    password: str
    otp: str | None = None


class Pengguna(BaseModel):
    id: int
    username: str
    nama: str
    peran: str
    wajib_ganti_password: bool
    alasan_ganti_password: Literal["AWAL", "KEDALUWARSA"] | None = None
    mfa_aktif: bool = False
    wajib_mfa: bool = False


class GantiPassword(BaseModel):
    lama: str
    baru: str = Field(min_length=1, max_length=128)


class Otp(BaseModel):
    otp: str = Field(min_length=6, max_length=8)


class MulaiMfa(BaseModel):
    rahasia: str
    uri: str
