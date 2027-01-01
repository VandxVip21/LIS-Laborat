import re

from fastapi import APIRouter, Depends, HTTPException, Body

from lis.core.config import get_settings
from lis.core.errors import TidakValid
from lis.services.wa_gateway import MultiWAGateway
from lis.core.audit import catat_audit
from lis.core.db import get_db
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from lis.models import NilaiKritisLapor

router = APIRouter(prefix="/wa", tags=["wa"])


@router.post("/send", response_model=dict)
async def send_wa(to: str, text: str, db: AsyncSession = Depends(get_db)):
    """Kirim pesan WA teks lewat gateway MultiWA."""
    settings = get_settings()
    gateway = MultiWAGateway(
        base_url=settings.wa_gateway_url,
        api_key=settings.wa_api_key,
        profile_id=settings.wa_profile_id,
    )
    try:
        await gateway.send_message(to, text)
    except TidakValid as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Gagal kirim WA: {str(e)}")
    await catat_audit(
        db,
        None,
        "WA_SEND",
        "wa_gateway",
        None,
        {"phone_masked": to[-4:]},
    )
    return {"status": "success", "message": f"WA terkirim ke {to}"}


async def kirim_wa_kritis(laporan: NilaiKritisLapor, nomor_dokter: str, pesan: str) -> str | None:
    """Kirim notifikasi WA nilai kritis via gateway MultiWA dan catat hasilnya ke laporan.

    Tidak melempar exception: kegagalan dicatat sebagai wa_status=GAGAL supaya pelaporan kritis di layar lab
    tetap tersimpan (temuan: WA mati tidak boleh menahan serah-terima nilai kritis).
    """
    from lis.core.config import get_settings

    st = get_settings()
    gateway = MultiWAGateway(
        base_url=st.wa_gateway_url,
        api_key=st.wa_api_key,
        profile_id=st.wa_profile_id,
    )
    try:
        resp = await gateway.send_message(nomor_dokter, pesan)
    except TidakValid:
        laporan.wa_phone = nomor_dokter
        laporan.wa_status = "GAGAL"
        return None
    mid = None
    if isinstance(resp, dict):
        data = resp.get("data") if isinstance(resp.get("data"), dict) else {}
        mid = data.get("messageId") or resp.get("messageId")
    laporan.wa_phone = nomor_dokter
    laporan.wa_status = "TERKIRIM"
    laporan.wa_message_id = str(mid) if mid else None
    return mid


def _normalisasi_nomor(wa_from: str) -> str:
    """Normalisasi nomor WA ke format 62xxxxxxxxxx (tanpa + / @c.us)."""
    s = (wa_from or "").strip()
    # buang suffix JID (@c.us, @s.whatsapp.net, dll)
    s = s.split("@")[0]
    # ambil digit saja
    s = re.sub(r"\D", "", s)
    if s.startswith("0") and len(s) == 12:
        s = "62" + s[1:]
    return s


def _parse_status(text: str) -> str | None:
    """Parse balasan dokter jadi status laporan kritis."""
    t = (text or "").strip().upper()
    if not t:
        return None
    # prioritas: ULANG lebih eksplisit
    if re.search(r"\bULANG\b", t) or re.search(r"\bREPEAT\b", t):
        return "ULANG"
    if re.search(r"\bSETUJU\b", t) or re.search(r"\bOK\b", t) or re.search(r"\bYA\b", t):
        return "SETUJU"
    # balasan lain dianggap catatan/diterima tapi tidak mengubah keputusan
    return "CATATAN"


# WA_CALLBACK_URL:
# Configure di dashboard MultiWA -> Integrations -> Webhooks -> Add Webhook
# URL: https://<host-api>/api/v1/wa/webhook
# Method: POST
# Event: message.received / message.created (sesuai dashboard MultiWA)
# Signature verification optional (bisa di-setting di MultiWA)

@router.post("/webhook", include_in_schema=False)
async def wa_webhook(payload: dict = Body(...), db: AsyncSession = Depends(get_db)):
    """Webhook balasan dokter untuk konfirmasi laporan nilai kritis.

    Payload umum MultiWA:
    - event: "message.received" (atau message.created)
    - data.from / data.fromNumber: nomor pengirim dokter
    - data.body / data.text: isi balasan (SETUJU / ULANG / catatan)
    - data.messageId / data.id: ID pesan
    """
    event = (payload.get("event") or "").strip().lower()
    # MultiWA bisa kirim message.received; terima beberapa varian aman
    if event not in {"message.received", "message.created", "message.incoming"}:
        return {"status": "ignored", "event": event}

    data = payload.get("data") or {}
    if not isinstance(data, dict):
        return {"status": "ignored", "reason": "invalid_data"}

    # abaikan pesan dari sistem sendiri
    if data.get("fromMe") is True:
        return {"status": "ignored", "reason": "from_me"}

    sender_raw = data.get("from") or data.get("fromNumber") or data.get("sender") or ""
    text = data.get("body") or data.get("text") or data.get("message") or ""
    message_id = data.get("messageId") or data.get("id")

    sender = _normalisasi_nomor(str(sender_raw))
    status_baru = _parse_status(str(text))
    if not sender or not status_baru:
        return {"status": "ignored", "reason": "missing_sender_or_text"}

    # cari laporan kritis TERKIRIM terbaru untuk nomor dokter ini
    stmt = (
        select(NilaiKritisLapor)
        .where(NilaiKritisLapor.wa_phone == sender)
        .where(NilaiKritisLapor.wa_status.in_(("TERKIRIM", "CATATAN")))
        .order_by(NilaiKritisLapor.waktu_lapor.desc(), NilaiKritisLapor.id.desc())
    )
    lapor = (await db.execute(stmt)).scalars().first()
    if not lapor:
        return {"status": "ok", "message": "no_pending_laporan"}

    lapor.wa_status = status_baru
    if message_id:
        lapor.wa_message_id = str(message_id)

    # catat audit (user None = webhook sistem)
    try:
        await catat_audit(
            db,
            None,
            "WA_KRITIS_REPLY",
            "nilai_kritis_lapor",
            lapor.id,
            {"wa_status": status_baru, "wa_phone": sender[-4:]},
        )
    except Exception:
        # audit gagal jangan gagalkan webhook
        pass

    await db.commit()
    return {"status": "processed", "lapor_id": lapor.id, "wa_status": status_baru}
