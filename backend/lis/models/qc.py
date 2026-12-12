from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Boolean, Date, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from lis.models.base import Base, pilihan, waktu_sekarang


class QcMaterial(Base):
    __tablename__ = "qc_material"
    __table_args__ = (pilihan("level", ("L1", "L2", "L3")),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    alat_id: Mapped[int] = mapped_column(ForeignKey("alat.id"))
    test_id: Mapped[int] = mapped_column(ForeignKey("lab_test.id"))
    nama_kontrol: Mapped[str] = mapped_column(String(60))
    no_lot: Mapped[str] = mapped_column(String(30))
    level: Mapped[str] = mapped_column(String(2))
    target_mean: Mapped[Decimal] = mapped_column(Numeric(12, 4))
    target_sd: Mapped[Decimal] = mapped_column(Numeric(12, 4))
    tgl_expired: Mapped[date | None] = mapped_column(Date)
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class QcHasil(Base):
    __tablename__ = "qc_hasil"
    __table_args__ = (pilihan("status", ("DITERIMA", "PERINGATAN", "DITOLAK")),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    qc_material_id: Mapped[int] = mapped_column(ForeignKey("qc_material.id"))
    nilai: Mapped[Decimal] = mapped_column(Numeric(12, 4))
    z_score: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))
    aturan_westgard: Mapped[str | None] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(10))
    tindakan: Mapped[str | None] = mapped_column(String(255))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    waktu: Mapped[datetime] = waktu_sekarang()
