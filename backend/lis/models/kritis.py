from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, Integer, SmallInteger, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from lis.models.base import Base, waktu_sekarang

if TYPE_CHECKING:
    from lis.models import User, LabOrder


class JadwalJaga(Base):
    """Jadwal jaga dan cadangan dokter PK per waktu."""
    __tablename__ = "jadwal_jaga"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tanggal: Mapped[date] = mapped_column(nullable=False)
    mulai_jam: Mapped[datetime | None] = mapped_column(nullable=True)
    selesai_jam: Mapped[datetime | None] = mapped_column(nullable=True)
    posisi: Mapped[str] = mapped_column(String(10), nullable=False)  # JAGA / CADANGAN
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    aktif: Mapped[bool] = mapped_column(default=True, server_default="true")

    user: Mapped["User"] = relationship(lazy="joined")


class ValidasiPermintaan(Base):
    """Satu permintaan validasi per laporan nilai kritis via WA."""
    __tablename__ = "validasi_permintaan"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("lab_order.id", ondelete="CASCADE"), nullable=False)
    hasil_ids: Mapped[list[int]] = mapped_column(JSONB, nullable=False)
    reply_code: Mapped[str] = mapped_column(String(8), unique=True, nullable=False)
    link_token: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    link_status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="active")  # active/expired/used/revoked
    link_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    otp_required: Mapped[bool] = mapped_column(default=False, server_default="false")
    otp_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    otp_attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    otp_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    otp_last_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    priority: Mapped[str] = mapped_column(String(10), nullable=False, server_default="normal")  # critical/normal
    wa_status: Mapped[str] = mapped_column(String(30), nullable=False, server_default="queued")
    waktu_kirim: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    doctor_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    doctor_wa: Mapped[str | None] = mapped_column(String(30), nullable=True)
    backup_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    backup_wa: Mapped[str | None] = mapped_column(String(30), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="pending")  # pending/approved/rerun_requested
    decision_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    decision_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    escalation_due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    escalation_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    escalation_stopped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    wa_message_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = waktu_sekarang()
    updated_at: Mapped[datetime] = waktu_sekarang()

    order: Mapped["LabOrder"] = relationship(lazy="joined")
    doctor_user: Mapped["User | None"] = relationship("User", foreign_keys=[doctor_user_id], lazy="joined")
    backup_user: Mapped["User | None"] = relationship("User", foreign_keys=[backup_user_id], lazy="joined")
    decision_by: Mapped["User | None"] = relationship("User", foreign_keys=[decision_by_user_id], lazy="joined")


class ValidasiWaLog(Base):
    """Log pesan WA keluar dan balasan masuk per permintaan."""
    __tablename__ = "validasi_wa_log"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    permintaan_id: Mapped[int] = mapped_column(ForeignKey("validasi_permintaan.id", ondelete="CASCADE"), nullable=False)
    direction: Mapped[str] = mapped_column(String(3), nullable=False)  # out / in
    at: Mapped[datetime] = waktu_sekarang()
    doctor_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    masked_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    status: Mapped[str | None] = mapped_column(String(30), nullable=True)
    resent_by: Mapped[str | None] = mapped_column(String(100), nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    raw_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    parsed_command: Mapped[str | None] = mapped_column(String(20), nullable=True)
    from_masked: Mapped[str | None] = mapped_column(String(20), nullable=True)
    matched: Mapped[bool] = mapped_column(default=False, server_default="false")
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    wa_message_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    phone_full: Mapped[str | None] = mapped_column(String(30), nullable=True)  # server only

    permintaan: Mapped["ValidasiPermintaan"] = relationship(lazy="joined")


class ValidasiCatatan(Base):
    """Catatan dari dokter (via WA CATATAN)."""
    __tablename__ = "validasi_catatan"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    permintaan_id: Mapped[int] = mapped_column(ForeignKey("validasi_permintaan.id", ondelete="CASCADE"), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    by_name: Mapped[str] = mapped_column(String(100), nullable=False)
    by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    at: Mapped[datetime] = waktu_sekarang()
    source: Mapped[str] = mapped_column(String(10), nullable=False, server_default="whatsapp")

    permintaan: Mapped["ValidasiPermintaan"] = relationship(lazy="joined")


class ValidasiAkses(Base):
    """Bearer token akses dokter ke halaman validasi."""
    __tablename__ = "validasi_akses"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    permintaan_id: Mapped[int] = mapped_column(ForeignKey("validasi_permintaan.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = waktu_sekarang()
    ip: Mapped[str | None] = mapped_column(String(45), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(255), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    permintaan: Mapped["ValidasiPermintaan"] = relationship(lazy="joined")
    user: Mapped["User | None"] = relationship(lazy="joined")
