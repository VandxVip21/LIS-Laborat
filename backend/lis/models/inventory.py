"""Inventory laboratorium (docs/12-inventory.md). Semua tabel berawalan inv_.

Jumlah stok selalu dalam satuan pakai, Numeric(14,3) supaya ml dan tes bisa desimal.
Hanya lis.services.inventory.stok yang boleh mengubah inv_batch.qty dan menulis inv_mutasi.
"""
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger, Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, Numeric, SmallInteger, String,
    Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from lis.models.base import Base, pilihan, waktu_sekarang

QTY = Numeric(14, 3)
UANG = Numeric(16, 2)

KATEGORI_INV = ("REAGEN", "KONTROL", "KALIBRATOR", "BMHP", "RAPID_TEST", "KIMIA", "MEDIA", "LAINNYA")
JENIS_LOKASI = ("GUDANG", "KULKAS", "FREEZER", "RUANG")
JENIS_SUPPLIER = ("DISTRIBUTOR", "KSO", "FARMASI_RS", "GUDANG_RS")
SUHU_SIMPAN = ("RUANG", "DINGIN", "BEKU")
STATUS_BATCH = ("TERSEDIA", "KARANTINA", "HABIS", "KADALUARSA", "DIMUSNAHKAN")
STATUS_BUKA = ("AKTIF", "HABIS", "KADALUARSA")
HASIL_CEK = ("DITERIMA", "KARANTINA", "DITOLAK")
STATUS_PERMINTAAN = ("DRAFT", "DIAJUKAN", "DISETUJUI", "DIKIRIM", "DITERIMA", "DITOLAK")
JENIS_MUTASI = (
    "MASUK", "PAKAI_PASIEN", "PAKAI_QC", "PAKAI_KALIBRASI", "PAKAI_RERUN", "PAKAI_HARIAN_ALAT", "PINDAH_KELUAR",
    "PINDAH_MASUK", "RUSAK", "KADALUARSA", "PENYESUAIAN", "RETUR",
)
JENIS_PAKAI = tuple(j for j in JENIS_MUTASI if j.startswith("PAKAI_"))
BASIS = ("PER_PARAMETER", "PER_PANEL", "PER_SAMPEL_ALAT", "PER_SPESIMEN", "PER_QC_RUN")
KEGIATAN = ("STARTUP", "SHUTDOWN", "PRIMING", "CUCI")
SESI_SUHU = ("PAGI", "SIANG", "SORE", "MALAM")


class InvKategori(Base):
    __tablename__ = "inv_kategori"
    __table_args__ = (pilihan("kode", KATEGORI_INV),)
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    kode: Mapped[str] = mapped_column(String(20), unique=True)
    nama: Mapped[str] = mapped_column(String(60))
    wajib_coa: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class InvLokasi(Base):
    __tablename__ = "inv_lokasi"
    __table_args__ = (pilihan("jenis", JENIS_LOKASI),
                      CheckConstraint("suhu_min IS NULL OR suhu_max IS NULL OR suhu_min <= suhu_max", name="rentang_suhu"))
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    kode: Mapped[str] = mapped_column(String(20), unique=True)
    nama: Mapped[str] = mapped_column(String(80))
    jenis: Mapped[str] = mapped_column(String(10))
    suhu_min: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    suhu_max: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    wajib_log_suhu: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Lokasi tempat stok dipakai langsung (bukan gudang); sumber pemotongan otomatis tanpa alat.
    lokasi_kerja: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class InvLokasiAlat(Base):
    """Lokasi kerja tiap alat. Pemakaian otomatis dari alat hanya mengambil stok di lokasi ini."""
    __tablename__ = "inv_lokasi_alat"
    lokasi_id: Mapped[int] = mapped_column(ForeignKey("inv_lokasi.id", ondelete="CASCADE"), primary_key=True)
    alat_id: Mapped[int] = mapped_column(ForeignKey("alat.id", ondelete="CASCADE"), primary_key=True)


class InvSupplier(Base):
    __tablename__ = "inv_supplier"
    __table_args__ = (pilihan("jenis", JENIS_SUPPLIER),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nama: Mapped[str] = mapped_column(String(120))
    jenis: Mapped[str] = mapped_column(String(12))
    kontak: Mapped[str | None] = mapped_column(String(100))
    no_hp: Mapped[str | None] = mapped_column(String(30))
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class InvBarang(Base):
    __tablename__ = "inv_barang"
    __table_args__ = (pilihan("suhu_simpan", SUHU_SIMPAN),
                      CheckConstraint("isi_per_satuan_beli > 0", name="isi_positif"),
                      CheckConstraint("stok_minimum >= 0", name="minimum_positif"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    kode: Mapped[str] = mapped_column(String(30), unique=True)
    nama: Mapped[str] = mapped_column(String(150))
    kategori_id: Mapped[int] = mapped_column(ForeignKey("inv_kategori.id"))
    merk: Mapped[str | None] = mapped_column(String(80))
    alat_id: Mapped[int | None] = mapped_column(ForeignKey("alat.id"))
    supplier_utama_id: Mapped[int | None] = mapped_column(ForeignKey("inv_supplier.id"))
    is_kso: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    satuan_beli: Mapped[str] = mapped_column(String(20))
    satuan_pakai: Mapped[str] = mapped_column(String(20))
    isi_per_satuan_beli: Mapped[Decimal] = mapped_column(QTY)
    stabilitas_buka_hari: Mapped[int | None] = mapped_column(SmallInteger)
    suhu_simpan: Mapped[str] = mapped_column(String(10), default="RUANG", server_default="RUANG")
    perlu_lot: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    stok_minimum: Mapped[Decimal] = mapped_column(QTY, default=0, server_default="0")
    lead_time_hari: Mapped[int] = mapped_column(SmallInteger, default=7, server_default="7")
    harga_terakhir: Mapped[Decimal | None] = mapped_column(UANG)  # per satuan beli
    barcode: Mapped[str | None] = mapped_column(String(60), unique=True)
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class InvBatch(Base):
    __tablename__ = "inv_batch"
    __table_args__ = (pilihan("status", STATUS_BATCH),
                      UniqueConstraint("barang_id", "lokasi_id", "no_lot", name="uq_inv_batch_barang_lokasi_lot"),
                      CheckConstraint("qty >= 0", name="qty_tidak_negatif"),
                      Index("idx_inv_batch_fefo", "barang_id", "status", "tgl_expired"))
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    kode: Mapped[str] = mapped_column(String(20), unique=True)  # isi barcode label batch
    barang_id: Mapped[int] = mapped_column(ForeignKey("inv_barang.id"))
    lokasi_id: Mapped[int] = mapped_column(ForeignKey("inv_lokasi.id"))
    no_lot: Mapped[str] = mapped_column(String(50))
    tgl_expired: Mapped[date | None] = mapped_column(Date)
    qty: Mapped[Decimal] = mapped_column(QTY, default=0, server_default="0")
    harga_satuan: Mapped[Decimal | None] = mapped_column(Numeric(16, 4))  # per satuan pakai
    tgl_terima: Mapped[date | None] = mapped_column(Date)
    penerimaan_detail_id: Mapped[int | None] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(12), default="TERSEDIA", server_default="TERSEDIA")


class InvBuka(Base):
    __tablename__ = "inv_buka"
    __table_args__ = (pilihan("status", STATUS_BUKA),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("inv_batch.id"), index=True)
    alat_id: Mapped[int | None] = mapped_column(ForeignKey("alat.id"))
    tgl_buka: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    tgl_kadaluarsa_buka: Mapped[date] = mapped_column(Date)
    qty_awal: Mapped[Decimal | None] = mapped_column(QTY)
    dibuka_oleh: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(10), default="AKTIF", server_default="AKTIF")
    label_dicetak: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class InvPermintaan(Base):
    __tablename__ = "inv_permintaan"
    __table_args__ = (pilihan("status", STATUS_PERMINTAAN),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    no_permintaan: Mapped[str] = mapped_column(String(30), unique=True)
    tujuan_supplier_id: Mapped[int] = mapped_column(ForeignKey("inv_supplier.id"))
    status: Mapped[str] = mapped_column(String(10), default="DRAFT", server_default="DRAFT")
    catatan: Mapped[str | None] = mapped_column(String(255))
    dibuat_oleh: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = waktu_sekarang()
    diajukan_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    alasan_tolak: Mapped[str | None] = mapped_column(String(255))
    dikirim_oleh: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    dikirim_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class InvPermintaanDetail(Base):
    __tablename__ = "inv_permintaan_detail"
    __table_args__ = (CheckConstraint("qty_minta > 0", name="qty_minta_positif"),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    permintaan_id: Mapped[int] = mapped_column(ForeignKey("inv_permintaan.id", ondelete="CASCADE"), index=True)
    barang_id: Mapped[int] = mapped_column(ForeignKey("inv_barang.id"))
    qty_minta: Mapped[Decimal] = mapped_column(QTY)  # satuan beli
    qty_disetujui: Mapped[Decimal | None] = mapped_column(QTY)
    alasan: Mapped[str | None] = mapped_column(String(255))


class InvPenerimaan(Base):
    __tablename__ = "inv_penerimaan"
    __table_args__ = (pilihan("status", ("DRAFT", "SELESAI")),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    no_penerimaan: Mapped[str] = mapped_column(String(30), unique=True)
    supplier_id: Mapped[int] = mapped_column(ForeignKey("inv_supplier.id"))
    permintaan_id: Mapped[int | None] = mapped_column(ForeignKey("inv_permintaan.id"))
    no_surat_jalan: Mapped[str | None] = mapped_column(String(60))
    no_faktur: Mapped[str | None] = mapped_column(String(60))
    tgl_terima: Mapped[date] = mapped_column(Date)
    suhu_saat_terima: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    catatan: Mapped[str | None] = mapped_column(String(255))
    diterima_oleh: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(10), default="DRAFT", server_default="DRAFT")
    selesai_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class InvPenerimaanDetail(Base):
    __tablename__ = "inv_penerimaan_detail"
    __table_args__ = (pilihan("hasil_cek", HASIL_CEK),
                      CheckConstraint("qty_beli > 0", name="qty_beli_positif"),
                      CheckConstraint("hasil_cek = 'DITERIMA' OR alasan IS NOT NULL", name="alasan_gagal_cek"))
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    penerimaan_id: Mapped[int] = mapped_column(ForeignKey("inv_penerimaan.id", ondelete="CASCADE"), index=True)
    barang_id: Mapped[int] = mapped_column(ForeignKey("inv_barang.id"))
    no_lot: Mapped[str] = mapped_column(String(50))
    tgl_expired: Mapped[date | None] = mapped_column(Date)
    qty_beli: Mapped[Decimal] = mapped_column(QTY)
    qty_pakai: Mapped[Decimal] = mapped_column(QTY)
    harga_satuan_beli: Mapped[Decimal | None] = mapped_column(UANG)
    kondisi_ok: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    coa_ada: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    lokasi_id: Mapped[int] = mapped_column(ForeignKey("inv_lokasi.id"))
    hasil_cek: Mapped[str] = mapped_column(String(10), default="DITERIMA", server_default="DITERIMA")
    alasan: Mapped[str | None] = mapped_column(String(255))
    batch_id: Mapped[int | None] = mapped_column(ForeignKey("inv_batch.id"))


class InvMutasi(Base):
    """Kartu stok. Hanya-tambah: pemicu basis data menolak UPDATE dan DELETE."""
    __tablename__ = "inv_mutasi"
    __table_args__ = (pilihan("jenis", JENIS_MUTASI),
                      CheckConstraint("qty <> 0", name="qty_bukan_nol"),
                      Index("idx_inv_mutasi_barang_waktu", "barang_id", "created_at"),
                      Index("idx_inv_mutasi_ref", "ref_tabel", "ref_id"))
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("inv_batch.id"), index=True)
    barang_id: Mapped[int] = mapped_column(ForeignKey("inv_barang.id"))
    lokasi_id: Mapped[int] = mapped_column(ForeignKey("inv_lokasi.id"))
    jenis: Mapped[str] = mapped_column(String(20))
    qty: Mapped[Decimal] = mapped_column(QTY)
    saldo_batch_setelah: Mapped[Decimal] = mapped_column(QTY)
    harga_satuan: Mapped[Decimal | None] = mapped_column(Numeric(16, 4))
    ref_tabel: Mapped[str | None] = mapped_column(String(40))
    ref_id: Mapped[int | None] = mapped_column(BigInteger)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    alasan: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = waktu_sekarang()


class InvAturanPakai(Base):
    __tablename__ = "inv_aturan_pakai"
    __table_args__ = (pilihan("basis", BASIS), CheckConstraint("qty_per_basis > 0", name="qty_positif"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    barang_id: Mapped[int] = mapped_column(ForeignKey("inv_barang.id"), index=True)
    test_id: Mapped[int | None] = mapped_column(ForeignKey("lab_test.id"))
    alat_id: Mapped[int | None] = mapped_column(ForeignKey("alat.id"))
    spesimen_tipe_id: Mapped[int | None] = mapped_column(ForeignKey("spesimen_tipe.id"))
    basis: Mapped[str] = mapped_column(String(16))
    qty_per_basis: Mapped[Decimal] = mapped_column(QTY)
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    catatan: Mapped[str | None] = mapped_column(String(255))


class InvTemplateHarian(Base):
    __tablename__ = "inv_template_harian"
    __table_args__ = (pilihan("kegiatan", KEGIATAN), CheckConstraint("qty > 0", name="qty_positif"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    alat_id: Mapped[int] = mapped_column(ForeignKey("alat.id"))
    barang_id: Mapped[int] = mapped_column(ForeignKey("inv_barang.id"))
    kegiatan: Mapped[str] = mapped_column(String(10))
    qty: Mapped[Decimal] = mapped_column(QTY)


class InvPemakaianOtomatis(Base):
    """Buku kunci idempoten: satu baris per peristiwa yang sudah memotong stok otomatis."""
    __tablename__ = "inv_pemakaian_otomatis"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    kunci: Mapped[str] = mapped_column(String(200), unique=True)
    aturan_id: Mapped[int | None] = mapped_column(ForeignKey("inv_aturan_pakai.id"))
    jenis: Mapped[str] = mapped_column(String(20))
    qty: Mapped[Decimal] = mapped_column(QTY)
    ref_tabel: Mapped[str] = mapped_column(String(40))
    ref_id: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = waktu_sekarang()


class InvPemakaianTertunda(Base):
    __tablename__ = "inv_pemakaian_tertunda"
    __table_args__ = (pilihan("status", ("TERBUKA", "SELESAI")), pilihan("jenis", JENIS_MUTASI),
                      CheckConstraint("qty > 0", name="qty_positif"))
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    barang_id: Mapped[int] = mapped_column(ForeignKey("inv_barang.id"), index=True)
    lokasi_id: Mapped[int | None] = mapped_column(ForeignKey("inv_lokasi.id"))
    jenis: Mapped[str] = mapped_column(String(20))
    qty: Mapped[Decimal] = mapped_column(QTY)
    ref_tabel: Mapped[str | None] = mapped_column(String(40))
    ref_id: Mapped[int | None] = mapped_column(BigInteger)
    alasan: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(10), default="TERBUKA", server_default="TERBUKA")
    created_at: Mapped[datetime] = waktu_sekarang()
    selesai_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    catatan_selesai: Mapped[str | None] = mapped_column(String(255))


class InvOpname(Base):
    __tablename__ = "inv_opname"
    __table_args__ = (pilihan("status", ("DRAFT", "DIHITUNG", "DISETUJUI")),
                      UniqueConstraint("periode", "lokasi_id", name="uq_inv_opname_periode_lokasi"))
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    periode: Mapped[str] = mapped_column(String(7))  # YYYY-MM
    lokasi_id: Mapped[int] = mapped_column(ForeignKey("inv_lokasi.id"))
    status: Mapped[str] = mapped_column(String(10), default="DRAFT", server_default="DRAFT")
    dibuat_oleh: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = waktu_sekarang()
    dihitung_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class InvOpnameDetail(Base):
    __tablename__ = "inv_opname_detail"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    opname_id: Mapped[int] = mapped_column(ForeignKey("inv_opname.id", ondelete="CASCADE"), index=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("inv_batch.id"))
    qty_sistem: Mapped[Decimal] = mapped_column(QTY)
    qty_fisik: Mapped[Decimal | None] = mapped_column(QTY)
    selisih: Mapped[Decimal | None] = mapped_column(QTY)
    alasan: Mapped[str | None] = mapped_column(String(255))


class InvPemusnahan(Base):
    __tablename__ = "inv_pemusnahan"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    no_berita_acara: Mapped[str] = mapped_column(String(40), unique=True)
    tgl: Mapped[date] = mapped_column(Date)
    saksi: Mapped[str] = mapped_column(String(255))
    metode: Mapped[str] = mapped_column(String(120))
    catatan: Mapped[str | None] = mapped_column(String(255))
    dibuat_oleh: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = waktu_sekarang()


class InvPemusnahanDetail(Base):
    __tablename__ = "inv_pemusnahan_detail"
    __table_args__ = (CheckConstraint("qty > 0", name="qty_positif"),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    pemusnahan_id: Mapped[int] = mapped_column(ForeignKey("inv_pemusnahan.id", ondelete="CASCADE"), index=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("inv_batch.id"))
    qty: Mapped[Decimal] = mapped_column(QTY)
    alasan: Mapped[str] = mapped_column(String(255))


class InvLogSuhu(Base):
    __tablename__ = "inv_log_suhu"
    __table_args__ = (pilihan("sesi", SESI_SUHU),
                      UniqueConstraint("lokasi_id", "tanggal", "sesi", name="uq_inv_log_suhu_lokasi_tanggal_sesi"),
                      CheckConstraint("NOT di_luar_rentang OR tindakan IS NOT NULL", name="tindakan_wajib"))
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    lokasi_id: Mapped[int] = mapped_column(ForeignKey("inv_lokasi.id"))
    tanggal: Mapped[date] = mapped_column(Date)
    sesi: Mapped[str] = mapped_column(String(6))
    waktu: Mapped[datetime] = waktu_sekarang()
    suhu: Mapped[Decimal] = mapped_column(Numeric(5, 1))
    kelembapan: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    di_luar_rentang: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    tindakan: Mapped[str | None] = mapped_column(Text)
    petugas_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
