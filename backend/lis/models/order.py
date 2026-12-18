from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, Integer, Numeric, SmallInteger, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from lis.models.base import Base, pilihan, waktu_sekarang

STATUS_ORDER = ("ORDER", "SAMPLING", "DITERIMA", "PROSES", "VERIFIKASI", "VALIDASI", "SELESAI", "BATAL")
STATUS_SPESIMEN = ("MENUNGGU", "DIAMBIL", "DITERIMA", "DITOLAK")


class LabOrder(Base):
    __tablename__ = "lab_order"
    __table_args__ = (
        pilihan("prioritas", ("RUTIN", "CITO")),
        pilihan("status", STATUS_ORDER),
        pilihan("sumber", ("SIMRS", "MANUAL", "MCU", "RUJUKAN_LUAR")),
        Index("idx_order_status_tgl", "status", "tgl_order"),
        Index("idx_order_rawat", "no_rawat"),
        Index("idx_order_tgl", "tgl_order"),
        Index("idx_order_pasien", "pasien_id"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    no_order: Mapped[str] = mapped_column(String(20), unique=True)
    no_lab: Mapped[str] = mapped_column(String(20), unique=True)
    pasien_id: Mapped[int] = mapped_column(ForeignKey("pasien.id"))
    no_rawat: Mapped[str | None] = mapped_column(String(20))
    dokter_pengirim_id: Mapped[int | None] = mapped_column(ForeignKey("dokter.id"))
    unit_id: Mapped[int | None] = mapped_column(ForeignKey("unit.id"))
    penjamin_id: Mapped[int | None] = mapped_column(ForeignKey("penjamin.id"))
    diagnosa_klinis: Mapped[str | None] = mapped_column(String(255))
    prioritas: Mapped[str] = mapped_column(String(5), default="RUTIN", server_default="RUTIN")
    status: Mapped[str] = mapped_column(String(10), default="ORDER", server_default="ORDER")
    sumber: Mapped[str] = mapped_column(String(12), default="MANUAL", server_default="MANUAL")
    tgl_order: Mapped[datetime] = waktu_sekarang()
    tgl_selesai: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    catatan: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    dibatalkan_oleh: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    alasan_batal: Mapped[str | None] = mapped_column(String(255))
    # Status bayar ditandai kasir; kasir hanya boleh mencetak hasil order yang sudah lunas/dijamin.
    lunas_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lunas_oleh: Mapped[int | None] = mapped_column(ForeignKey("users.id"))


class LabOrderItem(Base):
    __tablename__ = "lab_order_item"
    __table_args__ = (pilihan("status", ("AKTIF", "BATAL")),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("lab_order.id", ondelete="CASCADE"), index=True)
    test_id: Mapped[int] = mapped_column(ForeignKey("lab_test.id"))
    harga: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, server_default="0")
    status: Mapped[str] = mapped_column(String(5), default="AKTIF", server_default="AKTIF")


class Spesimen(Base):
    __tablename__ = "spesimen"
    __table_args__ = (pilihan("status", STATUS_SPESIMEN), Index("idx_spesimen_terima", "waktu_terima"))
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("lab_order.id", ondelete="CASCADE"), index=True)
    spesimen_tipe_id: Mapped[int] = mapped_column(ForeignKey("spesimen_tipe.id"))
    barcode: Mapped[str] = mapped_column(String(30), unique=True)
    waktu_ambil: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    petugas_ambil: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    waktu_terima: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    petugas_terima: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(10), default="MENUNGGU", server_default="MENUNGGU")
    alasan_tolak: Mapped[str | None] = mapped_column(String(100))
    # Penyimpanan dan pemusnahan (temuan audit T12)
    lokasi_simpan: Mapped[str | None] = mapped_column(String(60))
    waktu_simpan: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    petugas_simpan: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    waktu_musnah: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    petugas_musnah: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
