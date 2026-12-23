"""Endpoint untuk layar lab kritis: daftar kasus, acknowledge, lapor ke dokter."""
from datetime import date as dt_date, datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.auth import pengguna_aktif
from lis.core.db import get_db
from lis.core.errors import TidakValid
from lis.models import Hasil, LabOrder, Pasien, Unit, LabTest, NilaiKritisLapor, User
from lis.schemas.hasil import LaporKritis

router = APIRouter(prefix="/critical-cases", tags=["critical-cases"])

KRITIS_FLAGS = ("LL", "HH")

async def _ada_lapor(db: AsyncSession, hasil_id: int) -> bool:
    q = select(NilaiKritisLapor.id).where(NilaiKritisLapor.hasil_id == hasil_id)
    return (await db.execute(q)).scalar() is not None

def _parse_tanggal(raw: str | None) -> dt_date | None:
    if raw is None or raw == "" or raw.lower() == "today":
        return dt_date.today()
    try:
        return datetime.strptime(raw, "%Y-%m-%d").date()
    except ValueError:
        raise TidakValid("TIDAK_VALID", "Tanggal harus format YYYY-MM-DD atau 'today'")

@router.get("", response_model=list[dict])
async def list_kasus(
    date: str | None = Query(None, description="YYYY-MM-DD atau 'today' (default: today)"),
    tanggal: str | None = Query(None, description="(compat) alias date"),
    db: AsyncSession = Depends(get_db),
):
    """GET /critical-cases?date=today - daftar hasil kritis (LL/HH) tanpa lapor."""
    hari = _parse_tanggal(date or tanggal)
    stmt = (
        select(Hasil, LabOrder, Pasien, Unit, LabTest)
        .join(LabOrder, LabOrder.id == Hasil.order_id)
        .join(Pasien, Pasien.id == LabOrder.pasien_id)
        .outerjoin(Unit, Unit.id == LabOrder.unit_id)
        .join(LabTest, LabTest.id == Hasil.test_id)
        .where(Hasil.flag.in_(KRITIS_FLAGS))
        .where(func.date(LabOrder.tgl_order) == hari)
        .order_by(Hasil.id)
    )
    rows = (await db.execute(stmt)).all()

    cases = []
    for h, o, p, u, t in rows:
        if await _ada_lapor(db, h.id):
            continue
        cases.append({
            "id": h.id,
            "no_lab": o.no_lab,
            "pasien": p.nama,
            "mrn": p.no_rm,
            "unit": u.nama if u else None,
            "kode": t.kode,
            "nama": t.nama,
            "nilai": h.nilai,
            "satuan": t.satuan,
            "flag": h.flag,
            "input_at": h.input_at.isoformat() if h.input_at else None,
        })
    return cases


@router.post("/{hasil_id}/acknowledge")
async def acknowledge(
    hasil_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(pengguna_aktif),
):
    """POST /critical-cases/:id/acknowledge - tandai kasus kritis sudah ditangani."""
    h = await db.get(Hasil, hasil_id)
    if not h:
        raise TidakValid("TIDAK_DITEMUKAN", "Hasil tidak ditemukan.")
    lapor = (await db.execute(select(NilaiKritisLapor).where(NilaiKritisLapor.hasil_id == h.id))).scalar_one_or_none()
    if lapor and lapor.wa_status in ("approved", "rerun_requested"):
        raise TidakValid("SUDAH_VALIDASI", "Kasus sudah divalidasi dokter.")
    now = datetime.now()
    if lapor:
        lapor.handled_at = now
        lapor.handled_by_id = user.id
    else:
        db.add(NilaiKritisLapor(
            hasil_id=h.id,
            nilai=h.nilai,
            dilaporkan_ke=user.nama,
            via="SISTEM",
            handled_at=now,
            handled_by_id=user.id,
        ))
    await db.commit()
    return {"ok": True}


@router.post("/{hasil_id}/report")
async def report(
    hasil_id: int,
    data: LaporKritis,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(pengguna_aktif),
):
    """POST /critical-cases/:id/report - serah laporan nilai kritis ke penerima."""
    h = await db.get(Hasil, hasil_id)
    if not h:
        raise TidakValid("TIDAK_DITEMUKAN", "Hasil tidak ditemukan.")
    if h.flag not in KRITIS_FLAGS:
        raise TidakValid("BUKAN_KRITIS", f"{h.flag} bukan nilai kritis.")
    if not data.read_back:
        raise TidakValid("READ_BACK_WAJIB", "Laporan wajib dibacakan ulang (read-back).")
    lapor = (await db.execute(select(NilaiKritisLapor).where(NilaiKritisLapor.hasil_id == h.id))).scalar_one_or_none()
    payload = data.model_dump(exclude_none=True)
    if lapor is None:
        lapor = NilaiKritisLapor(
            hasil_id=h.id,
            nilai=h.nilai,
            petugas_id=user.id,
            **payload,
        )
        db.add(lapor)
    else:
        for k, v in payload.items():
            setattr(lapor, k, v)
    await db.commit()
    return {"ok": True, "lapor_id": lapor.id}
