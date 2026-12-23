"""Endpoint untuk validasi dokter via WhatsApp."""
import hashlib
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, Header, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.auth import pengguna_aktif
from lis.core.config import get_settings
from lis.core.db import get_db
from lis.core.errors import Ditolak, TidakValid
from lis.core.security import hash_token
from lis.models import User, Pasien, LabOrder, Sesi
from lis.models.kritis import ValidasiPermintaan, ValidasiWaLog, ValidasiAkses
from lis.services.wa_gateway import MultiWAGateway

router = APIRouter(prefix="/validation-requests", tags=["validation-requests"])


async def _info_pasien(db: AsyncSession, o: LabOrder | None) -> dict:
    if not o:
        return {"nama": "Unknown", "mrn": "Unknown"}
    p = (await db.execute(select(Pasien).where(Pasien.id == o.pasien_id))).scalar_one_or_none()
    return {
        "nama": p.nama if p else "Unknown",
        "mrn": p.no_rm if p else "Unknown",
    }


async def _cek_access_token(db: AsyncSession, token: str | None) -> ValidasiPermintaan | None:
    """Verifikasi Bearer token dari ValidasiAkses. Token harus aktif dan belum expired."""
    if not token:
        return None
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    akses = (await db.execute(
        select(ValidasiAkses)
        .where(ValidasiAkses.token_hash == token_hash, ValidasiAkses.expires_at > datetime.now(timezone.utc))
    )).scalar_one_or_none()
    if not akses:
        return None
    return await db.get(ValidasiPermintaan, akses.permintaan_id)

async def _user_sesi_opsional(request: Request, db: AsyncSession) -> User | None:
    token = request.cookies.get("lis_sesi")
    if not token:
        return None
    now = datetime.now(timezone.utc)
    sesi = (await db.execute(select(Sesi).where(Sesi.token_hash == hash_token(token)))).scalar_one_or_none()
    if not sesi or sesi.kedaluwarsa <= now:
        return None
    user = await db.get(User, sesi.user_id)
    return user if user and user.aktif else None

def _bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip() or None
    return None

@router.get("")
async def list_requests(
    status: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(pengguna_aktif),
):
    """GET /validation-requests?status=pending"""
    stmt = select(ValidasiPermintaan).order_by(ValidasiPermintaan.created_at.desc())
    if status:
        stmt = stmt.where(ValidasiPermintaan.wa_status == status)
    permintaan = (await db.execute(stmt)).scalars().all()

    out = []
    for p in permintaan:
        out.append({
            "id": p.id,
            "order_id": p.order_id,
            "priority": p.priority,
            "wa_status": p.wa_status,
            "doctor_name": p.doctor_user.nama if p.doctor_user else None,
            "status": p.status,
            "escalation_due_at": p.escalation_due_at.isoformat() if p.escalation_due_at else None,
            "created_at": p.created_at.isoformat() if p.created_at else None,
        })
    return out

@router.get("/{request_id}")
async def detail(
    request_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    token: str | None = Query(None, description="Bearer token dari tautan"),
    authorization: str | None = Header(None),
):
    """GET /validation-requests/:id - detail permintaan validasi.

    Dokter PK: Bearer access token (Authorization header atau query token).
    Petugas lab: sesi cookie biasa.
    """
    bearer = token or _bearer(authorization)
    p = await _cek_access_token(db, bearer) if bearer else None
    if p and p.id != request_id:
        raise Ditolak("TOKEN_TIDAK_COCOK", "Token tidak cocok dengan permintaan ini.")
    if not p:
        # fallback sesi petugas
        user = await _user_sesi_opsional(request, db)
        if not user:
            raise Ditolak("BELUM_MASUK", "Silakan masuk atau gunakan token akses.")
        p = await db.get(ValidasiPermintaan, request_id)
    if not p:
        raise TidakValid("TIDAK_DITEMUKAN", "Permintaan validasi tidak ditemukan.")

    o = await db.get(LabOrder, p.order_id)

    return {
        "id": p.id,
        "order_id": p.order_id,
        "priority": p.priority,
        "reply_code": p.reply_code,
        "wa_status": p.wa_status,
        "link_status": p.link_status,
        "link_token": p.link_token if p.link_status == "active" else None,
        "doctor_name": p.doctor_user.nama if p.doctor_user else None,
        "backup_name": p.backup_user.nama if p.backup_user else None,
        "status": p.status,
        "patient": await _info_pasien(db, o),
        "hasil_ids": p.hasil_ids,
        "decision": {
            "status": p.status,
            "by": p.decision_by.nama if p.decision_by else None,
            "at": p.decision_at.isoformat() if p.decision_at else None,
        },
    }


@router.get("/{request_id}/wa-logs")
async def wa_logs(
    request_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(pengguna_aktif),
):
    """GET /validation-requests/:id/wa-logs - log komunikasi WA."""
    p = await db.get(ValidasiPermintaan, request_id)
    if not p:
        raise TidakValid("TIDAK_DITEMUKAN", "Permintaan validasi tidak ditemukan.")
    logs = (await db.execute(
        select(ValidasiWaLog).where(ValidasiWaLog.permintaan_id == request_id).order_by(ValidasiWaLog.at.desc())
    )).scalars().all()
    return [{
        "id": l.id,
        "at": l.at.isoformat() if l.at else None,
        "direction": l.direction,
        "doctor_name": l.doctor_name,
        "masked_phone": l.masked_phone,
        "status": l.status,
        "resent_by": l.resent_by,
        "error": l.error,
        "raw_text": l.raw_text,
        "parsed_command": l.parsed_command,
    } for l in logs]


@router.post("/{request_id}/resend-wa")
async def resend_wa(
    request_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(pengguna_aktif),
):
    """POST /validation-requests/:id/resend-wa - kirim ulang WA ke penerima yang masih wajib konfirmasi."""
    p = await db.get(ValidasiPermintaan, request_id)
    if not p:
        raise TidakValid("TIDAK_DITEMUKAN", "Permintaan validasi tidak ditemukan.")
    if not p.doctor_wa and p.doctor_user_id:
        u = await db.get(User, p.doctor_user_id)
        if u and u.wa_phone:
            p.doctor_wa = u.wa_phone
    if not p.doctor_wa:
        raise TidakValid("TIDAK_VALID", "Tidak ada nomor WA doctor yang tersedia.")

    st = get_settings()
    gw = MultiWAGateway(
        base_url=st.wa_gateway_url,
        api_key=st.wa_api_key,
        profile_id=st.wa_profile_id,
    )
    pesan = f"LIS: Validasi kritis {p.reply_code}. Silakan konfirmasi dengan SETUJU atau ULANG."

    try:
        await gw.send_message(p.doctor_wa, pesan)
    except Exception as e:
        raise TidakValid("WA_SEND_FAILED", str(e))

    p.wa_status = "sent"
    db.add(ValidasiWaLog(
        permintaan_id=p.id,
        direction="out",
        doctor_name=p.doctor_user.nama if p.doctor_user else None,
        masked_phone=p.doctor_wa[-4:] if p.doctor_wa else None,
        status="sent",
        resent_by=user.nama,
    ))
    await db.commit()
    return {"ok": True, "wa_status": "sent"}

# ------------------------------------------------------------------ escalation scheduler
async def _dokter_wa_dari_jadwal(db: AsyncSession, hari: date, token: User | None) -> str | None:
    """Cari nomor WA dokter jaga hari ini. Jaga dulu, lalu cadangan."""
    from lis.models.kritis import JadwalJaga
    from lis.models import User as UserModel
    stmt = (
        select(JadwalJaga)
        .where(JadwalJaga.tanggal == hari, JadwalJaga.aktif.is_(True))
        .order_by(JadwalJaga.posisi == "JAGA", JadwalJaga.id)
    )
    jadwal = (await db.execute(stmt)).scalars().all()
    for j in jadwal:
        u = await db.get(UserModel, j.user_id)
        if u and u.wa_phone:
            return u.wa_phone
    return None

@router.post("/escalate")
async def escalate_pending(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(pengguna_aktif),
):
    """POST /validation-requests/escalate - kirim WA eskalasi untuk yang overdue."""
    from datetime import date
    hari_ini = date.today()
    sekarang = datetime.now(timezone.utc)

    stmt = (
        select(ValidasiPermintaan)
        .where(ValidasiPermintaan.escalation_due_at <= sekarang)
        .where(ValidasiPermintaan.wa_status.notin_(["approved", "rerun_requested"]))
        .where(ValidasiPermintaan.status == "pending")
        .where(ValidasiPermintaan.link_status != "used")
        .order_by(ValidasiPermintaan.escalation_due_at)
    )
    permintaan = (await db.execute(stmt)).scalars().all()

    if not permintaan:
        return {"sent": 0, "skipped": []}

    st = get_settings()
    gw = MultiWAGateway(
        base_url=st.wa_gateway_url,
        api_key=st.wa_api_key,
        profile_id=st.wa_profile_id,
    )

    terkirim = 0
    skipped = []
    for p in permintaan:
        # Tentukan nomber WA tujuan: jaga hari ini atau backup
        wa_tujuan = p.doctor_wa
        pengirim = p.doctor_user.nama if p.doctor_user else "Sistem"

        if not wa_tujuan:
            wa_tujuan = p.backup_wa
            pengirim = p.backup_user.nama if p.backup_user else "Sistem"

        if not wa_tujuan:
            wa_tujuan = await _dokter_wa_dari_jadwal(db, hari_ini, user)
            pengirim = "Jadwal Jaga (" + (pengirim or "Dokter") + ")"

        if not wa_tujuan:
            skipped.append({"id": p.id, "reason": "no_wa_recipient"})
            continue

        pesan = f"LIS: Eskalasi - validasi kritis {p.reply_code} belum direspons. Silakan konfirmasi SETUJU atau ULANG."

        try:
            await gw.send_message(wa_tujuan, pesan)
            p.wa_status = "escalated"
            p.escalation_sent_at = sekarang
            if p.escalation_stopped_at is None:
                p.escalation_stopped_at = sekarang
            terkirim += 1
            db.add(ValidasiWaLog(
                permintaan_id=p.id,
                direction="out",
                doctor_name=pengirim,
                masked_phone=wa_tujuan[-4:],
                status="escalated",
                resent_by="escalator",
            ))
        except Exception as e:
            skipped.append({"id": p.id, "reason": str(e)})

    await db.commit()
    return {"sent": terkirim, "skipped": skipped}