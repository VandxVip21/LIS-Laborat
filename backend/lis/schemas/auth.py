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

    model_config = {"from_attributes": True}


class GantiPassword(BaseModel):
    lama: str
    baru: str = Field(min_length=8, max_length=128)
