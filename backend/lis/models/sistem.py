from datetime import date, datetime

from sqlalchemy import (BigInteger, Boolean, Date, DateTime, ForeignKey, Index, Integer, SmallInteger, String, Text,
                        text)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from lis.models.base import Base, pilihan, waktu_sekarang

PERAN = ("ADMIN", "SAMPLING", "ANALIS", "DOKTER_PK", "KASIR", "KOORDINATOR", "LOGISTIK")


class Role(Base):
    __tablename__ = "roles"
    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    kode: Mapped[str] = mapped_column(String(30), unique=True)
    nama: Mapped[str] = mapped_column(String(60))


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    nama: Mapped[str] = mapped_column(String(100))
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"))
    no_sip: Mapped[str | None] = mapped_column(String(50))
    ttd_path: Mapped[str | None] = mapped_column(String(255))
    aktif: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    created_at: Mapped[datetime] = waktu_sekarang()
    terakhir_login: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    wajib_ganti_password: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    gagal_login: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    terkunci_sampai: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    password_diganti_at: Mapped[datetime] = waktu_sekarang()
    aktif_sejak: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # diaktifkan lagi oleh admin
<<<<<<< HEAD
    # WA fields for Dokter PK
    wa_phone: Mapped[str | None] = mapped_column(String(30), nullable=True, index=True)
=======
    # 62xxxxxxxxxx (lis/core/telepon.py), hanya akun DOKTER_PK, unik antar akun (migrasi 0013).
    # Dibaca service WhatsApp; NULL = tidak bisa dikirimi WA.
    no_wa: Mapped[str | None] = mapped_column(String(20))
>>>>>>> main

    role: Mapped[Role] = relationship(lazy="joined")

    __table_args__ = (
        Index("uq_users_no_wa", "no_wa", unique=True, postgresql_where=text("no_wa IS NOT NULL")),
    )

    @property
    def peran(self) -> str:
        return self.role.kode


class PasswordRiwayat(Base):
    __tablename__ = "password_riwayat"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    waktu: Mapped[datetime] = waktu_sekarang()


class Sesi(Base):
    __tablename__ = "sesi"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    dibuat: Mapped[datetime] = waktu_sekarang()
    kedaluwarsa: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ip: Mapped[str | None] = mapped_column(String(45))
    user_agent: Mapped[str | None] = mapped_column(String(255))


class AuditLog(Base):
    __tablename__ = "audit_log"
    __table_args__ = (Index("idx_audit_ref", "tabel", "ref_id"), Index("idx_audit_waktu", "waktu"))
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(Integer)
    aksi: Mapped[str] = mapped_column(String(50))
    tabel: Mapped[str | None] = mapped_column(String(50))
    ref_id: Mapped[int | None] = mapped_column(BigInteger)
    detail: Mapped[dict | None] = mapped_column(JSONB)
    ip_address: Mapped[str | None] = mapped_column(String(45))
    waktu: Mapped[datetime] = waktu_sekarang()
    # Diisi trigger audit_log_rantai (migrasi 0002); jangan diisi dari aplikasi.
    urutan: Mapped[int] = mapped_column(BigInteger, unique=True, server_default=None)
    hash_sebelum: Mapped[str | None] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64))


class Pengaturan(Base):
    __tablename__ = "pengaturan"
    kunci: Mapped[str] = mapped_column(String(50), primary_key=True)
    nilai: Mapped[str | None] = mapped_column(Text)


class NomorUrut(Base):
    __tablename__ = "nomor_urut"
    __table_args__ = (pilihan("jenis", ("NO_LAB", "PASIEN_LUAR")),)
    jenis: Mapped[str] = mapped_column(String(20), primary_key=True)
    tanggal: Mapped[date] = mapped_column(Date, primary_key=True)
    terakhir: Mapped[int] = mapped_column(Integer, default=0)


class IntegrasiOutbox(Base):
    __tablename__ = "integrasi_outbox"
    __table_args__ = (
        pilihan("tujuan", ("SIMRS", "SATUSEHAT")),
        pilihan("status", ("ANTRI", "TERKIRIM", "GAGAL")),
        Index("idx_outbox_status", "status", "tujuan"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("lab_order.id"))
    tujuan: Mapped[str] = mapped_column(String(10))
    resource: Mapped[str] = mapped_column(String(40))
    payload: Mapped[dict | None] = mapped_column(JSONB)
    response: Mapped[dict | None] = mapped_column(JSONB)
    resource_id: Mapped[str | None] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(10), default="ANTRI", server_default="ANTRI")
    percobaan: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    updated_at: Mapped[datetime] = waktu_sekarang()
