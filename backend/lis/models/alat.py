from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, Numeric, SmallInteger, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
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
    host: Mapped[str | None] = mapped_column(String(255))   # IP alat (TCP_CLIENT) atau path folder (FOLDER)
    port: Mapped[str | None] = mapped_column(String(120))   # nomor port TCP atau '/dev/ttyUSB0@9600' (SERIAL)
    bidirectional: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    profil: Mapped[str | None] = mapped_column(String(30))  # kunci di lis.alat.profil.PROFIL
    # TCP_SERVER: IP/jaringan yang boleh menyambung, dipisah koma; kosong = semua (andalkan firewall).
    ip_diizinkan: Mapped[str | None] = mapped_column(String(255))
    # Ditulis middleware (lis alat jalankan); status_waktu juga denyut: lama tidak diperbarui = middleware mati.
    status_koneksi: Mapped[str | None] = mapped_column(String(12))
    status_ket: Mapped[str | None] = mapped_column(String(255))
    status_waktu: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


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
        Index("idx_msg_tindakan", "waktu", postgresql_where=text("perlu_tindakan AND ditangani_at IS NULL")),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    alat_id: Mapped[int] = mapped_column(ForeignKey("alat.id"))
    arah: Mapped[str] = mapped_column(String(3))
    barcode: Mapped[str | None] = mapped_column(String(30))
    payload: Mapped[str] = mapped_column(Text)
    status_parse: Mapped[str] = mapped_column(String(15), default="BARU", server_default="BARU")
    error_msg: Mapped[str | None] = mapped_column(String(255))
    waktu: Mapped[datetime] = waktu_sekarang()
    rincian: Mapped[list | None] = mapped_column(JSONB)  # per spesimen: parameter tersimpan/dilewati dan alasannya
    perlu_tindakan: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    ditangani_oleh: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    ditangani_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    catatan_tindakan: Mapped[str | None] = mapped_column(String(255))
