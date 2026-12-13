from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

JenisLokasi = Literal["GUDANG", "KULKAS", "FREEZER", "RUANG"]
JenisSupplier = Literal["DISTRIBUTOR", "KSO", "FARMASI_RS", "GUDANG_RS"]
SuhuSimpan = Literal["RUANG", "DINGIN", "BEKU"]
Basis = Literal["PER_PARAMETER", "PER_PANEL", "PER_SAMPEL_ALAT", "PER_SPESIMEN", "PER_QC_RUN"]
Kegiatan = Literal["STARTUP", "SHUTDOWN", "PRIMING", "CUCI"]
Sesi = Literal["PAGI", "SIANG", "SORE", "MALAM"]
HasilCek = Literal["DITERIMA", "KARANTINA", "DITOLAK"]
JenisPakaiManual = Literal["PAKAI_KALIBRASI", "PAKAI_HARIAN_ALAT", "PAKAI_QC", "PAKAI_RERUN", "RUSAK", "KADALUARSA",
                           "RETUR"]
Qty = Decimal


class _Baca(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int


# ------------------------------------------------------------------ master
class KategoriTulis(BaseModel):
    kode: Literal["REAGEN", "KONTROL", "KALIBRATOR", "BMHP", "RAPID_TEST", "KIMIA", "MEDIA", "LAINNYA"]
    nama: str = Field(min_length=1, max_length=60)
    wajib_coa: bool = False


class KategoriBaca(_Baca, KategoriTulis):
    pass


class LokasiTulis(BaseModel):
    kode: str = Field(min_length=1, max_length=20)
    nama: str = Field(min_length=1, max_length=80)
    jenis: JenisLokasi
    suhu_min: Decimal | None = None
    suhu_max: Decimal | None = None
    wajib_log_suhu: bool = False
    lokasi_kerja: bool = False
    aktif: bool = True


class LokasiBaca(_Baca, LokasiTulis):
    pass


class SupplierTulis(BaseModel):
    nama: str = Field(min_length=1, max_length=120)
    jenis: JenisSupplier
    kontak: str | None = Field(None, max_length=100)
    no_hp: str | None = Field(None, max_length=30)
    aktif: bool = True


class SupplierBaca(_Baca, SupplierTulis):
    pass


class BarangTulis(BaseModel):
    kode: str = Field(min_length=1, max_length=30)
    nama: str = Field(min_length=1, max_length=150)
    kategori_id: int
    merk: str | None = Field(None, max_length=80)
    alat_id: int | None = None
    supplier_utama_id: int | None = None
    is_kso: bool = False
    satuan_beli: str = Field(min_length=1, max_length=20)
    satuan_pakai: str = Field(min_length=1, max_length=20)
    isi_per_satuan_beli: Decimal = Field(gt=0)
    stabilitas_buka_hari: int | None = Field(None, ge=1, le=3650)
    suhu_simpan: SuhuSimpan = "RUANG"
    perlu_lot: bool = True
    stok_minimum: Decimal = Field(Decimal(0), ge=0)
    lead_time_hari: int = Field(7, ge=0, le=365)
    harga_terakhir: Decimal | None = Field(None, ge=0)
    barcode: str | None = Field(None, max_length=60)
    aktif: bool = True


class BarangBaca(_Baca, BarangTulis):
    pass


class AturanTulis(BaseModel):
    barang_id: int
    test_id: int | None = None
    alat_id: int | None = None
    spesimen_tipe_id: int | None = None
    basis: Basis
    qty_per_basis: Decimal = Field(gt=0)
    aktif: bool = True
    catatan: str | None = Field(None, max_length=255)


class AturanBaca(_Baca, AturanTulis):
    pass


class TemplateTulis(BaseModel):
    alat_id: int
    barang_id: int
    kegiatan: Kegiatan
    qty: Decimal = Field(gt=0)


class TemplateBaca(_Baca, TemplateTulis):
    pass


class Simulasi(BaseModel):
    test_ids: list[int] = Field(min_length=1)


# ------------------------------------------------------------------ operasional
class Buka(BaseModel):
    batch: str = Field(min_length=1, max_length=60, description="Kode batch (scan label) atau id batch")
    alat_id: int | None = None
    qty_awal: Decimal | None = Field(None, gt=0)


class PakaiManual(BaseModel):
    jenis: JenisPakaiManual
    qty: Decimal = Field(gt=0)
    batch_id: int | None = None
    barang_id: int | None = None
    lokasi_id: int | None = None
    alat_id: int | None = None
    alasan: str | None = Field(None, max_length=255)


class PakaiTemplate(BaseModel):
    alat_id: int
    kegiatan: Kegiatan


class Pindah(BaseModel):
    batch_id: int
    qty: Decimal = Field(gt=0)
    lokasi_tujuan_id: int
    alasan: str | None = Field(None, max_length=255)


class Alasan(BaseModel):
    alasan: str = Field(min_length=3, max_length=255)


class PermintaanItem(BaseModel):
    barang_id: int
    qty_minta: Decimal = Field(gt=0)
    alasan: str | None = Field(None, max_length=255)


class PermintaanTulis(BaseModel):
    tujuan_supplier_id: int
    catatan: str | None = Field(None, max_length=255)
    item: list[PermintaanItem] = Field(min_length=1)


class Persetujuan(BaseModel):
    qty_disetujui: dict[int, Decimal] = Field(default_factory=dict, description="detail_id -> qty (satuan beli)")


class PenerimaanItem(BaseModel):
    barang_id: int
    no_lot: str | None = Field(None, max_length=50)
    tgl_expired: date | None = None
    qty_beli: Decimal = Field(gt=0)
    harga_satuan_beli: Decimal | None = Field(None, ge=0)
    kondisi_ok: bool = True
    coa_ada: bool = False
    lokasi_id: int
    hasil_cek: HasilCek = "DITERIMA"
    alasan: str | None = Field(None, max_length=255)


class PenerimaanTulis(BaseModel):
    supplier_id: int
    permintaan_id: int | None = None
    no_surat_jalan: str | None = Field(None, max_length=60)
    no_faktur: str | None = Field(None, max_length=60)
    tgl_terima: date
    suhu_saat_terima: Decimal | None = None
    catatan: str | None = Field(None, max_length=255)
    item: list[PenerimaanItem] = Field(min_length=1)


class OpnameBuat(BaseModel):
    periode: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    lokasi_id: int


class OpnameIsi(BaseModel):
    detail_id: int
    qty_fisik: Decimal = Field(ge=0)
    alasan: str | None = Field(None, max_length=255)


class PemusnahanItem(BaseModel):
    batch_id: int
    qty: Decimal = Field(gt=0)
    alasan: str = Field(min_length=3, max_length=255)


class PemusnahanTulis(BaseModel):
    tgl: date
    saksi: str = Field(min_length=3, max_length=255)
    metode: str = Field(min_length=3, max_length=120)
    catatan: str | None = Field(None, max_length=255)
    item: list[PemusnahanItem] = Field(min_length=1)


class LogSuhuTulis(BaseModel):
    lokasi_id: int
    tanggal: date
    sesi: Sesi
    suhu: Decimal = Field(ge=-90, le=80)
    kelembapan: Decimal | None = Field(None, ge=0, le=100)
    tindakan: str | None = Field(None, max_length=1000)

    @field_validator("tindakan")
    @classmethod
    def _rapi(cls, v: str | None) -> str | None:
        return (v or "").strip() or None


class Mutasi(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    batch_id: int
    jenis: str
    qty: Decimal
    saldo_batch_setelah: Decimal
    created_at: datetime
