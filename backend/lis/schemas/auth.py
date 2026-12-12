from typing import Literal

from pydantic import BaseModel, Field


class Masuk(BaseModel):
    username: str
    password: str


class Pengguna(BaseModel):
    id: int
    username: str
    nama: str
    peran: str
    wajib_ganti_password: bool
    alasan_ganti_password: Literal["AWAL", "KEDALUWARSA"] | None = None


class GantiPassword(BaseModel):
    lama: str
    baru: str = Field(min_length=1, max_length=128)

