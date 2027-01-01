from datetime import datetime
from decimal import Decimal
import ipaddress
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, computed_field

from lis.alat.profil import PROFIL

Peran = Literal["ADMIN", "SAMPLING", "ANALIS", "DOKTER_PK", "KASIR", "KOORDINATOR", "LOGISTIK"]


class _Baca(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Dokter ---
class DokterTulis(BaseModel):
    kode: str = Field(min_length=1, max_length=20)
    nama: str = Field(min_length=1, max_length=100)
    spesialis: str | None = None
    ihs_practitioner: str | None = None
    aktif: bool = True


class DokterBaca(_Baca, DokterTulis):
    id: int


# --- Unit ---
class UnitTulis(BaseModel):
    kode: str = Field(min_length=1, max_length=20)
    nama: str = Field(min_length=1, max_length=100)
    tipe: Literal["RAJAL", "RANAP", "IGD", "MCU", "LUAR"]


class UnitBaca(_Baca, UnitTulis):
    id: int


# --- Penjamin ---
class PenjaminTulis(BaseModel):
    kode: str = Field(min_length=1, max_length=20)
    nama: str = Field(min_length=1, max_length=100)


class PenjaminBaca(_Baca, PenjaminTulis):
    id: int


# --- Kategori ---
class KategoriTulis(BaseModel):
    nama: str = Field(min_length=1, max_length=60)
    urutan: int = 0


class KategoriBaca(_Baca, KategoriTulis):
    id: int


# --- Tipe spesimen ---
class SpesimenTipeTulis(BaseModel):
    kode: str = Field(min_length=1, max_length=20)
    nama: str = Field(min_length=1, max_length=60)
    warna_tabung: str | None = None
    volume_ml: Decimal | None = None
    stabilitas_jam: int | None = None
    snomed_code: str | None = None


class SpesimenTipeBaca(_Baca, SpesimenTipeTulis):
    id: int


# --- Pemeriksaan ---
class PemeriksaanTulis(BaseModel):
    kode: str = Field(min_length=1, max_length=20)
    nama: str = Field(min_length=1, max_length=100)
    kategori_id: int
    spesimen_tipe_id: int | None = None
    is_panel: bool = False
    is_orderable: bool = True
    tipe_hasil: Literal["NUMERIK", "TEKS", "PILIHAN", "HITUNG"] = "NUMERIK"
    rumus: str | None = None
    pilihan_hasil: str | None = None
    satuan: str | None = None
    desimal: int = Field(1, ge=0, le=4)
    metode: str | None = None
    loinc_code: str | None = None
    tat_menit: int | None = None
    batas_mustahil_min: Decimal | None = None
    batas_mustahil_max: Decimal | None = None
    delta_persen: Decimal | None = Field(None, gt=0, le=1000)
    delta_hari: int = Field(7, ge=1, le=365)
    tarif: Decimal = Decimal(0)
    urutan_cetak: int = 0
    aktif: bool = True


class Anggota(BaseModel):
    test_id: int
    kode: str
    nama: str
    urutan: int


class PemeriksaanBaca(_Baca, PemeriksaanTulis):
    id: int
    kategori_nama: str
    spesimen_kode: str | None
    anggota: list[Anggota] = []


class AnggotaTulis(BaseModel):
    test_id: int
    urutan: int = 0


class RujukanTulis(BaseModel):
    jk: Literal["L", "P", "S"] = "S"
    umur_min_hari: int = Field(0, ge=0)
    umur_max_hari: int = Field(54750, ge=0)
    nilai_min: Decimal | None = None
    nilai_max: Decimal | None = None
    kritis_min: Decimal | None = None
    kritis_max: Decimal | None = None
    teks_rujukan: str | None = None


class RujukanBaca(_Baca, RujukanTulis):
    id: int


# --- Alat ---
KodeProfil = Literal[tuple(PROFIL)]  # type: ignore[valid-type]


def _daftar_ip(v: str) -> str | None:
    """'192.168.1.10, 192.168.1.0/24' -> dinormalkan; kosong = semua alamat boleh menyambung."""
    if len(v) > 255:
        raise ValueError("Daftar IP terlalu panjang (maks. 255 karakter).")
    bagian = [x for x in v.replace(";", ",").replace(" ", ",").split(",") if x]
    try:
        return ", ".join(str(ipaddress.ip_network(x, strict=False)).removesuffix("/32").removesuffix("/128")
                         for x in bagian) or None
    except ValueError as e:
        raise ValueError(f"Alamat IP tidak valid: {e}") from None


# Validator di dalam union (bukan Annotated terluar) supaya ikut terbawa ke skema PUT parsial (_parsial).
DaftarIp = Annotated[str, AfterValidator(_daftar_ip)] | None

class AlatTulis(BaseModel):
    nama: str = Field(min_length=1, max_length=100)
    merk: str | None = None
    protokol: Literal["ASTM", "HL7", "LIS2-A2", "FILE", "LAINNYA"]
    koneksi: Literal["SERIAL", "TCP_SERVER", "TCP_CLIENT", "FOLDER"]
    host: str | None = Field(None, max_length=255)
    port: str | None = Field(None, max_length=120)
    bidirectional: bool = False
    aktif: bool = True
    profil: KodeProfil | None = None  # Literal, bukan validator: ikut terbawa ke skema PUT parsial
    ip_diizinkan: DaftarIp = None  # TCP_SERVER: hanya IP/jaringan ini yang boleh mengirim hasil


class AlatBaca(_Baca, AlatTulis):
    id: int
    status_koneksi: str | None = None
    status_ket: str | None = None
    status_waktu: datetime | None = None


class MappingTulis(BaseModel):
    kode_alat: str = Field(min_length=1, max_length=30)
    test_id: int
    faktor: Decimal = Decimal(1)


class MappingBaca(MappingTulis):
    test_kode: str


# --- User ---
class UserBuat(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_.-]+$")
    nama: str = Field(min_length=1, max_length=100)
    peran: Peran
    password: str = Field(min_length=8, max_length=128)
    no_sip: str | None = None
    # Bentuk bebas (08xx, +62xx, 62xx, berspasi/berstrip); dinormalkan ke 62xx di endpoint (lis/core/telepon.py).
    no_wa: str | None = None


class UserUbah(BaseModel):
    nama: str | None = Field(None, min_length=1, max_length=100)
    peran: Peran | None = None
    aktif: bool | None = None
    no_sip: str | None = None
    no_wa: str | None = None  # tidak dikirim = tetap; "" atau null = dikosongkan
    password: str | None = Field(None, min_length=8, max_length=128)


class UserBaca(_Baca):
    """Hanya untuk ADMIN (GET/POST/PUT /users), jadi no_wa dikirim lengkap."""
    id: int
    username: str
    nama: str
    peran: str
    no_sip: str | None
    no_wa: str | None
    aktif: bool
    wajib_ganti_password: bool
    terakhir_login: datetime | None
    terkunci_sampai: datetime | None = Field(exclude=True)

    @computed_field
    @property
    def terkunci(self) -> bool:
        from datetime import timezone
        from datetime import datetime as dt

        return bool(self.terkunci_sampai and self.terkunci_sampai > dt.now(timezone.utc))
