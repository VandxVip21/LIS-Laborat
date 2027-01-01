from datetime import datetime
from decimal import Decimal
from textwrap import dedent

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, Integer, Numeric, SmallInteger, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from lis.models.base import Base, pilihan, waktu_sekarang

STATUS_HASIL = ("KOSONG", "DRAFT", "VERIFIKASI", "VALIDASI")
FLAG = ("N", "L", "H", "LL", "HH", "A")


class Hasil(Base):
    __tablename__ = "hasil"
    __table_args__ = (
        pilihan("flag", FLAG),
        pilihan("sumber", ("ALAT", "MANUAL", "HITUNG")),
        pilihan("status", STATUS_HASIL),
        UniqueConstraint("order_id", "test_id", name="uq_hasil"),
        Index("idx_hasil_status", "status"),
        Index("idx_hasil_flag", "flag", "status"),
        Index("idx_hasil_test", "test_id"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("lab_order.id", ondelete="CASCADE"))
    order_item_id: Mapped[int] = mapped_column(ForeignKey("lab_order_item.id", ondelete="CASCADE"))
    test_id: Mapped[int] = mapped_column(ForeignKey("lab_test.id"))
    spesimen_id: Mapped[int | None] = mapped_column(ForeignKey("spesimen.id"))
    nilai: Mapped[str | None] = mapped_column(String(100))
    nilai_numerik: Mapped[Decimal | None] = mapped_column(Numeric(14, 4))
    satuan: Mapped[str | None] = mapped_column(String(30))
    rujukan_teks: Mapped[str | None] = mapped_column(String(100))
    flag: Mapped[str | None] = mapped_column(String(2))
    sumber: Mapped[str] = mapped_column(String(6), default="MANUAL", server_default="MANUAL")
    alat_id: Mapped[int | None] = mapped_column(ForeignKey("alat.id"))
    status: Mapped[str] = mapped_column(String(10), default="KOSONG", server_default="KOSONG")
    input_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    input_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verified_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    validated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    validated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    catatan: Mapped[str | None] = mapped_column(String(255))
    revisi: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")


class HasilRiwayat(Base):
    __tablename__ = "hasil_riwayat"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    hasil_id: Mapped[int] = mapped_column(ForeignKey("hasil.id", ondelete="CASCADE"), index=True)
    nilai_lama: Mapped[str | None] = mapped_column(String(100))
    nilai_baru: Mapped[str | None] = mapped_column(String(100))
    status_lama: Mapped[str | None] = mapped_column(String(20))
    status_baru: Mapped[str | None] = mapped_column(String(20))
    alasan: Mapped[str | None] = mapped_column(String(255))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    waktu: Mapped[datetime] = waktu_sekarang()


class NilaiKritisLapor(Base):
    __tablename__ = "nilai_kritis_lapor"
    __table_args__ = (pilihan("via", ("TELEPON", "WA", "LANGSUNG", "SISTEM")),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    hasil_id: Mapped[int] = mapped_column(ForeignKey("hasil.id", ondelete="CASCADE"), index=True)
    nilai: Mapped[str | None] = mapped_column(String(100))  # nilai yang dilaporkan; nilai lain wajib dilapor ulang
    dilaporkan_ke: Mapped[str] = mapped_column(String(100))
    via: Mapped[str] = mapped_column(String(10))
    read_back: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    waktu_lapor: Mapped[datetime] = waktu_sekarang()
    petugas_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    # Konfirmasi dokter lewat WA MultiWA: wa_phone = nomor tujuan pesan; wa_status = TERKIRIM/SETUJU/ULANG/CATATAN/GAGAL.
    wa_phone: Mapped[str | None] = mapped_column(String(30), nullable=True, comment="Nomor WA dokter penerima")
    wa_status: Mapped[str | None] = mapped_column(String(20), nullable=True, comment="Status konfirmasi WA: TERKIRIM, SETUJU, ULANG, CATATAN, GAGAL")
    wa_message_id: Mapped[str | None] = mapped_column(String(100), nullable=True, comment="ID pesan WA untuk tracking reply")
    # New fields for critical case workflow
    actions: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    receiver_role: Mapped[str | None] = mapped_column(String(50), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    handled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    handled_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    escalation_acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    escalation_acknowledged_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    escalation_acknowledged_due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class DokumenHasil(Base):
    """Lembar hasil final yang pernah dicetak; kode dipasang sebagai QR untuk verifikasi keaslian (temuan T7)."""
    __tablename__ = "dokumen_hasil"
    __table_args__ = (UniqueConstraint("order_id", "hash_isi", name="uq_dokumen_isi"),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("lab_order.id", ondelete="CASCADE"), index=True)
    kode: Mapped[str] = mapped_column(String(40), unique=True)
    hash_isi: Mapped[str] = mapped_column(String(64))
    isi: Mapped[dict] = mapped_column(JSONB)
    dibuat_oleh: Mapped[int] = mapped_column(ForeignKey("users.id"))
    dibuat_at: Mapped[datetime] = waktu_sekarang()


class PemberitahuanRevisi(Base):
    """Koreksi hasil yang sudah keluar wajib disampaikan ke pengirim (temuan audit T8)."""
    __tablename__ = "pemberitahuan_revisi"
    __table_args__ = (pilihan("via", ("TELEPON", "WA", "LANGSUNG", "SISTEM", "CETAK_ULANG")),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("lab_order.id", ondelete="CASCADE"), index=True)
    hasil_id: Mapped[int] = mapped_column(ForeignKey("hasil.id", ondelete="CASCADE"))
    nilai_lama: Mapped[str | None] = mapped_column(String(100))
    nilai_baru: Mapped[str | None] = mapped_column(String(100))
    alasan: Mapped[str] = mapped_column(String(255))
    dikoreksi_oleh: Mapped[int] = mapped_column(ForeignKey("users.id"))
    dikoreksi_at: Mapped[datetime] = waktu_sekarang()
    disampaikan_ke: Mapped[str | None] = mapped_column(String(100))
    via: Mapped[str | None] = mapped_column(String(12))
    keterangan: Mapped[str | None] = mapped_column(String(255))
    petugas_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    disampaikan_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
