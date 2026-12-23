from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class ValidationLink(BaseModel):
    """Respons saat mengakses tautan validasi."""
    status: str  # active/expired/used/revoked
    reply_code: Optional[str] = None
    expires_at: Optional[datetime] = None
    otp_required: bool = False
    order_id: Optional[int] = None
    patient_name: Optional[str] = None
    patient_mrn: Optional[str] = None
    test_code: Optional[str] = None
    test_name: Optional[str] = None
    critical_value: Optional[str] = None
    unit: Optional[str] = None


class LinkOpened(BaseModel):
    """Respons saat membuka tautan (tanpa OTP)."""
    request_id: int
    access_token: str
    status: str


class OtpSent(BaseModel):
    """Respons setelah mengirim OTP."""
    masked_phone: str  # nomor WA yang ditujukan, hanya 4 digit terakhir
    resend_after_seconds: int = 120  # cooldown pengiriman ulang
    attempts_left: int = 3


class OtpVerified(BaseModel):
    """Respons setelah verifikasi OTP berhasil."""
    request_id: int
    access_token: str
    status: str = "open"


class ValidationRequestDetail(BaseModel):
    """Detail permintaan validasi untuk dokter (dengan Bearer token)."""
    id: int
    order_id: int
    priority: str
    wa_status: str
    link_status: str
    doctor_name: Optional[str] = None
    backup_name: Optional[str] = None
    status: str  # pending/approved/rerun_requested
    patient: dict  # {nama, mrn}
    hasil_ids: list[int]
    decision: dict  # {status, by, at}

    class Config:
        from_attributes = True