"""Endpoint untuk tautan validasi dokter PK (tanpa login akun LIS).

Alur:
1. Dokter klik tautan WA → GET /validation-links/:token
   → status: active/expired/used/revoked, ada reply_code, expires_at, otp_required
2. Jika otp_required=false: POST /validation-links/:token/open → access_token + request_id
3. Jika otp_required=true: POST /validation-links/:token/otp → kirim OTP, tunggu 2 min
4. POST /validation-links/:token/otp/verify → verifikasi kode, dapat access_token + request_id
5. Dengan access_token: GET /validation-requests/:id (Authorization: Bearer <token>)
"""
import hashlib
import secrets
import time
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.status import HTTP_401_UNAUTHORIZED, HTTP_410_GONE

from lis.core.config import get_settings
from lis.core.db import get_db
from lis.core.errors import TidakValid
from lis.models import LabOrder, LabTest, Pasien, Unit, User
from lis.models.kritis import (
    ValidasiPermintaan, ValidasiAkses, ValidasiWaLog, JadwalJaga
)
from lis.services.wa_gateway import MultiWAGateway

from lis.schemas.validation_links import ValidationLink, LinkOpened, OtpSent, OtpVerified

router = APIRouter(prefix="/validation-links", tags=["validation-links"])

# Rate limiting sederhana (in-memory) - reset tiap hari
_otp_last_sent: dict[str, int] = {}  # global -> timestamp
OTP_COOLDOWN_SEC = 120  # jangan kirim ulang < 2 menit
OTP_MAX_ATTEMPTS = 3
OTP_EXPIRY_MINUTES = 10


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@router.get("/{token}", response_model=ValidationLink)
async def get_validation_link(
    token: str,
    db: AsyncSession = Depends(get_db),
):
    """GET /validation-links/:token - info tautan validasi (publik, tanpa auth)."""
    p = await db.execute(
        select(ValidasiPermintaan)
        .where(ValidasiPermintaan.link_token == token, ValidasiPermintaan.link_status != "revoked")
    ).scalar_one_or_none()

    if not p:
        raise HTTPException(
            status_code=HTTP_410_GONE,
            detail={"detail": "Tautan tidak valid atau sudah digunakan.", "status": "expired"}
        )

    if p.link_status == "used":
        raise HTTPException(
            status_code=HTTP_410_GONE,
            detail={"detail": "Tautan sudah digunakan.", "status": "used"}
        )

    if p.link_expires_at and p.link_expires_at < datetime.now(timezone.utc):
        p.link_status = "expired"
        await db.commit()
        raise HTTPException(
            status_code=HTTP_410_GONE,
            detail={"detail": "Tautan kadaluarsa.", "status": "expired"}
        )

    o = await db.get(LabOrder, p.order_id)
    pn = o.pasien_id if o else None
    pasien = await db.get(Pasien, pn) if pn else None

    return ValidationLink(
        status=p.link_status,
        reply_code=p.reply_code,
        expires_at=p.link_expires_at,
        otp_required=p.otp_required,
        order_id=p.order_id,
        patient_name=pasien.nama if pasien else None,
        patient_mrn=pasien.no_rm if pasien else None,
        test_code=None,
        test_name=None,
        critical_value=None,
        unit=None,
    )


@router.post("/{token}/open", response_model=LinkOpened)
async def open_link(
    token: str,
    db: AsyncSession = Depends(get_db),
):
    """POST /validation-links/:token/open - buka tautan, dapatkan access token (tanpa OTP)."""
    p = await db.execute(
        select(ValidasiPermintaan)
        .where(ValidasiPermintaan.link_token == token, ValidasiPermintaan.link_status == "active")
    ).scalar_one_or_none()

    if not p:
        raise HTTPException(
            status_code=HTTP_410_GONE,
            detail={"detail": "Tautan tidak valid, sudah digunakan, atau kadaluarsa.", "status": "expired"}
        )

    if p.link_expires_at and p.link_expires_at < datetime.now(timezone.utc):
        p.link_status = "expired"
        await db.commit()
        raise HTTPException(status_code=HTTP_410_GONE, detail="Tautan kadaluarsa.")

    access_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(access_token.encode()).hexdigest()

    akses = ValidasiAkses(
        token_hash=token_hash,
        permintaan_id=p.id,
        user_id=None,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
    )
    db.add(akses)

    p.link_status = "used"
    await db.commit()

    db.add(ValidasiWaLog(
        permintaan_id=p.id,
        direction="in",
        doctor_name=None,
        masked_phone=None,
        status="token_opened",
        resent_by=None,
        reason="Link accessed (public page)",
    ))
    await db.commit()

    return LinkOpened(
        request_id=p.id,
        access_token=access_token,
        status="open",
    )


@router.post("/{token}/otp", response_model=OtpSent)
async def send_otp(
    token: str,
    db: AsyncSession = Depends(get_db),
):
    """POST /validation-links/:token/otp - kirim OTP ke dokter (dengan rate limit)."""
    now_ts = int(time.time())
    if _otp_last_sent.get("global", 0) + OTP_COOLDOWN_SEC > now_ts:
        remaining = (_otp_last_sent.get("global", 0) + OTP_COOLDOWN_SEC) - now_ts
        raise TidakValid("RATE_LIMIT", f"Tunggu {remaining} detik sebelum mengirim ulang OTP.")
    _otp_last_sent["global"] = now_ts

    p = await db.execute(
        select(ValidasiPermintaan)
        .where(ValidasiPermintaan.link_token == token, ValidasiPermintaan.link_status == "active")
    ).scalar_one_or_none()

    if not p:
        raise TidakValid("TIDAK_DITEMUKAN", "Permintaan tidak ditemukan.")

    wa_phone = p.doctor_wa
    if not wa_phone and p.doctor_user_id:
        user = await db.get(User, p.doctor_user_id)
        if user:
            wa_phone = user.wa_phone

    if not wa_phone:
        raise TidakValid("TIDAK_VALID", "Dokter tidak memiliki nomor WA yang terdaftar.")

    otp_code = f'{secrets.randbelow(9000) + 1000}'
    otp_hash = hashlib.sha256(otp_code.encode()).hexdigest()
    p.otp_hash = otp_hash
    p.otp_attempts = 0
    p.otp_expires_at = datetime.now(timezone.utc) + timedelta(minutes=OTP_EXPIRY_MINUTES)
    p.otp_last_sent_at = datetime.now(timezone.utc)

    st = get_settings()
    gw = MultiWAGateway(
        base_url=st.wa_gateway_url,
        api_key=st.wa_api_key,
        profile_id=st.wa_profile_id,
    )

    masked = wa_phone[-4:] if len(wa_phone) >= 4 else wa_phone
    pesan = (f"LIS: Kode verifikasi tautan kritis: {otp_code}. "
             f"Berlaku {OTP_EXPIRY_MINUTES} menit. Tidak berarti langsung setujui.")

    try:
        await gw.send_message(wa_phone, pesan)
    except Exception as e:
        raise TidakValid("WA_SEND_FAILED", str(e))

    db.add(ValidasiWaLog(
        permintaan_id=p.id,
        direction="out",
        doctor_name=p.doctor_user.nama if p.doctor_user else None,
        masked_phone=masked,
        status="otp_sent",
        resent_by="system",
        raw_text=otp_code,
    ))
    await db.commit()

    return OtpSent(
        masked_phone=masked,
        resend_after_seconds=OTP_COOLDOWN_SEC,
        attempts_left=OTP_MAX_ATTEMPTS,
    )


@router.post("/{token}/otp/verify", response_model=OtpVerified)
async def verify_otp(
    token: str,
    code: str = Query(..., description="Kode OTP 4 digit"),
    db: AsyncSession = Depends(get_db),
):
    """POST /validation-links/:token/otp/verify - verifikasi OTP, dapatkan access token."""
    p = await db.execute(
        select(ValidasiPermintaan)
        .where(ValidasiPermintaan.link_token == token)
    ).scalar_one_or_none()

    if not p:
        raise TidakValid("TIDAK_DITEMUKAN", "Permintaan tidak ditemukan.")

    if not p.otp_hash or not p.otp_expires_at:
        raise HTTPException(
            status_code=HTTP_401_UNAUTHORIZED,
            detail={"detail": "OTP tidak dikirim atau sudah expired.", "attempts_left": 0}
        )

    if datetime.now(timezone.utc) > p.otp_expires_at:
        p.link_status = "expired"
        await db.commit()
        raise HTTPException(
            status_code=HTTP_401_UNAUTHORIZED,
            detail={"detail": "OTP kadaluarsa.", "attempts_left": 0}
        )

    expected_hash = hashlib.sha256(code.encode()).hexdigest()
    if p.otp_hash != expected_hash:
        p.otp_attempts = (p.otp_attempts or 0) + 1
        if p.otp_attempts >= OTP_MAX_ATTEMPTS:
            raise HTTPException(
                status_code=HTTP_401_UNAUTHORIZED,
                detail={"detail": "Banyak percobaan OTP salah.", "attempts_left": 0}
            )
        await db.commit()
        raise HTTPException(
            status_code=HTTP_401_UNAUTHORIZED,
            detail={"detail": "Kode OTP salah.", "attempts_left": OTP_MAX_ATTEMPTS - p.otp_attempts}
        )

    access_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(access_token.encode()).hexdigest()

    akses = ValidasiAkses(
        token_hash=token_hash,
        permintaan_id=p.id,
        user_id=None,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
    )
    db.add(akses)

    p.link_status = "used"
    await db.commit()

    db.add(ValidasiWaLog(
        permintaan_id=p.id,
        direction="in",
        doctor_name=p.doctor_user.nama if p.doctor_user else None,
        masked_phone=p.doctor_wa[-4:] if p.doctor_wa else None,
        status="otp_verified",
        resent_by=None,
    ))
    await db.commit()

    return OtpVerified(
        request_id=p.id,
        access_token=access_token,
        status="open",
    )