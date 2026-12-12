from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Boolean, ForeignKey, Index, Numeric, SmallInteger, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from lis.models.base import Base, pilihan, waktu_sekarang


class Alat(Base):
    __tablename__ = "alat"
    __table_args__ = (
        pilihan("protokol", ("ASTM", "HL7", "LIS2-A2", "FILE", "LAINNYA")),
        pilihan("koneksi", ("SERIAL", "TCP_SERVER", "TCP_CLIENT", "FOLDER")),
    )
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    nama: Mapped[str] = mapped_column(String(100))
    merk: Mapped[str | None] = mapped_column(String(60))
    protokol: Mapped[str] = mapped_column(String(10))
    koneksi: Mapped[str] = mapped_column(String(12))
    host: Mapped[str | None] = mapped_column(String(60))
    port: Mapped[str | None] = mapped_column(String(20))
    bidirectional: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class AlatTestMap(Base):
    __tablename__ = "alat_test_map"
    alat_id: Mapped[int] = mapped_column(ForeignKey("alat.id"), primary_key=True)
    kode_alat: Mapped[str] = mapped_column(String(30), primary_key=True)
    test_id: Mapped[int] = mapped_column(ForeignKey("lab_test.id"))
    faktor: Mapped[Decimal] = mapped_column(Numeric(10, 4), default=1, server_default="1")


class InstrumentMessage(Base):
    __tablename__ = "instrument_message"
    __table_args__ = (
        pilihan("arah", ("IN", "OUT")),
        pilihan("status_parse", ("BARU", "OK", "GAGAL", "TIDAK_DIKENAL")),
        Index("idx_msg_barcode", "barcode"),
        Index("idx_msg_status", "status_parse", "waktu"),
        Index("idx_msg_alat_waktu", "alat_id", "waktu"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    alat_id: Mapped[int] = mapped_column(ForeignKey("alat.id"))
    arah: Mapped[str] = mapped_column(String(3))
    barcode: Mapped[str | None] = mapped_column(String(30))
    payload: Mapped[str] = mapped_column(Text)
    status_parse: Mapped[str] = mapped_column(String(15), default="BARU", server_default="BARU")
    error_msg: Mapped[str | None] = mapped_column(String(255))
    waktu: Mapped[datetime] = waktu_sekarang()
