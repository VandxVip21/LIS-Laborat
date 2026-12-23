"""Menu Alat: status koneksi analyzer, log pesan, dan tindak lanjut pesan yang tidak bisa disimpan otomatis."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from lis.alat.astm import parse_astm
from lis.alat.hl7 import parse_hl7
from lis.alat.layanan import BATAS_DENYUT
from lis.alat.profil import PROFIL, profil_untuk
from lis.alat.simpan import proses_pesan
from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran, ip_dari
from lis.core.db import get_db
from lis.core.errors import AturanDilanggar, TidakDitemukan
from lis.models import Alat, AlatTestMap, InstrumentMessage, LabTest, User
from lis.schemas.alat import PesanDetail, PesanRingkas, ProfilBaca, SaranBaris, SaranMapping, Selesai, StatusAlat

router = APIRouter(prefix="/alat", tags=["alat"])
pembaca = butuh_peran("ADMIN", "ANALIS", "DOKTER_PK")
petugas = butuh_peran("ADMIN", "ANALIS")


def hidup(status_waktu: datetime | None) -> bool:
    return status_waktu is not None and status_waktu > datetime.now(timezone.utc) - timedelta(seconds=BATAS_DENYUT)


@router.get("/profil", response_model=list[ProfilBaca])
async def daftar_profil(_=Depends(pembaca)):
    return [ProfilBaca(kode=p.kode, nama=p.nama, merk=p.merk, bidang=p.bidang, protokol=p.protokol, koneksi=p.koneksi,
                       port=p.port, dua_arah=p.dua_arah, catatan=p.catatan, jumlah_kode=len(p.peta))
            for p in PROFIL.values()]


@router.get("/status", response_model=list[StatusAlat])
async def status(db: AsyncSession = Depends(get_db), _=Depends(pembaca)):
    terakhir = dict((await db.execute(select(InstrumentMessage.alat_id, func.max(InstrumentMessage.waktu))
                                      .where(InstrumentMessage.arah == "IN")
                                      .group_by(InstrumentMessage.alat_id))).all())
    tindakan = dict((await db.execute(select(InstrumentMessage.alat_id, func.count())
                                      .where(InstrumentMessage.perlu_tindakan, InstrumentMessage.ditangani_at.is_(None))
                                      .group_by(InstrumentMessage.alat_id))).all())
    mapping = dict((await db.execute(select(AlatTestMap.alat_id, func.count()).group_by(AlatTestMap.alat_id))).all())
    alat = (await db.execute(select(Alat).order_by(Alat.aktif.desc(), Alat.nama))).scalars()
    return [StatusAlat(id=a.id, nama=a.nama, merk=a.merk, profil=a.profil,
                       profil_nama=PROFIL[a.profil].nama if a.profil in PROFIL else None, protokol=a.protokol,
                       koneksi=a.koneksi, host=a.host, port=a.port, bidirectional=a.bidirectional, aktif=a.aktif,
                       ip_diizinkan=a.ip_diizinkan,
                       status_koneksi=a.status_koneksi, status_ket=a.status_ket, status_waktu=a.status_waktu,
                       layanan_hidup=hidup(a.status_waktu), pesan_terakhir=terakhir.get(a.id),
                       perlu_tindakan=tindakan.get(a.id, 0), jumlah_mapping=mapping.get(a.id, 0))
            for a in alat]


def _ringkas(m: InstrumentMessage, alat_nama: str, oleh: str | None, detail: bool = False):
    data = {k: getattr(m, k) for k in PesanRingkas.model_fields if hasattr(m, k)}
    data.update(alat_nama=alat_nama, ditangani_oleh_nama=oleh)
    if detail:
        return PesanDetail(**data, payload=m.payload, rincian=m.rincian)
    return PesanRingkas(**data)


def _query_pesan():
    u = aliased(User)
    return (select(InstrumentMessage, Alat.nama, u.nama).join(Alat, Alat.id == InstrumentMessage.alat_id)
            .outerjoin(u, u.id == InstrumentMessage.ditangani_oleh))


@router.get("/pesan", response_model=list[PesanRingkas])
async def daftar_pesan(alat_id: int | None = None, perlu_tindakan: bool = False, q: str | None = None,
                       batas: int = 200, db: AsyncSession = Depends(get_db), _=Depends(pembaca)):
    stmt = _query_pesan().order_by(InstrumentMessage.id.desc()).limit(min(max(batas, 1), 1000))
    if alat_id:
        stmt = stmt.where(InstrumentMessage.alat_id == alat_id)
    if perlu_tindakan:
        stmt = stmt.where(InstrumentMessage.perlu_tindakan, InstrumentMessage.ditangani_at.is_(None))
    if q and q.strip():
        stmt = stmt.where(or_(InstrumentMessage.barcode.ilike(f"%{q.strip()}%"),
                              InstrumentMessage.error_msg.ilike(f"%{q.strip()}%")))
    return [_ringkas(m, n, o) for m, n, o in await db.execute(stmt)]


async def _detail(db: AsyncSession, id: int) -> PesanDetail:
    row = (await db.execute(_query_pesan().where(InstrumentMessage.id == id))).first()
    if row is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Pesan alat tidak ditemukan.")
    return _ringkas(*row, detail=True)


@router.get("/pesan/{id}", response_model=PesanDetail)
async def detail_pesan(id: int, db: AsyncSession = Depends(get_db), _=Depends(pembaca)):
    return await _detail(db, id)


@router.post("/pesan/{id}/proses-ulang", response_model=PesanDetail)
async def proses_ulang(id: int, request: Request, db: AsyncSession = Depends(get_db), u: User = Depends(petugas)):
    """Proses ulang pesan masuk, mis. setelah mapping dilengkapi atau order didaftarkan. Hasil tetap tercatat dari alat."""
    m = await db.get(InstrumentMessage, id, with_for_update=True)
    if m is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Pesan alat tidak ditemukan.")
    if m.arah != "IN":
        raise AturanDilanggar("BUKAN_PESAN_MASUK", "Hanya pesan dari alat yang bisa diproses ulang.")
    alat = await db.get(Alat, m.alat_id)
    try:
        pesan = parse_hl7(m.payload) if alat.protokol == "HL7" else parse_astm(m.payload)
    except ValueError as e:
        raise AturanDilanggar("PESAN_RUSAK", f"Pesan tidak bisa dibaca: {e}") from None
    await proses_pesan(db, alat, m, pesan)
    await catat_audit(db, u.id, "PROSES_ULANG_PESAN_ALAT", "instrument_message", m.id,
                      {"alat": alat.nama, "barcode": m.barcode}, ip_dari(request))
    await db.commit()
    return await _detail(db, id)


@router.post("/pesan/{id}/selesai", response_model=PesanDetail)
async def tandai_selesai(id: int, data: Selesai, request: Request, db: AsyncSession = Depends(get_db),
                         u: User = Depends(petugas)):
    m = await db.get(InstrumentMessage, id, with_for_update=True)
    if m is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Pesan alat tidak ditemukan.")
    m.ditangani_oleh, m.ditangani_at, m.catatan_tindakan = u.id, datetime.now(timezone.utc), data.catatan
    await catat_audit(db, u.id, "SELESAI_PESAN_ALAT", "instrument_message", m.id, {"barcode": m.barcode},
                      ip_dari(request))
    await db.commit()
    return await _detail(db, id)


@router.get("/{id}/saran-mapping", response_model=SaranMapping)
async def saran_mapping(id: int, db: AsyncSession = Depends(get_db), _=Depends(butuh_peran("ADMIN"))):
    """Mapping lazim dari profil alat, dicocokkan dengan kode pemeriksaan di master. Belum disimpan."""
    alat = await db.get(Alat, id)
    if alat is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Alat tidak ditemukan.")
    tes = {t.kode.upper(): t for t in (await db.execute(select(LabTest).where(LabTest.aktif.is_(True),
                                                                              LabTest.is_panel.is_(False)))).scalars()}
    mapping, tanpa = [], []
    for kode_alat, calon in profil_untuk(alat.profil, alat.protokol).peta:
        t = next((tes[c.upper()] for c in calon if c.upper() in tes), None)
        if t is None:
            tanpa.append(kode_alat)
        elif all(m.test_id != t.id for m in mapping):
            mapping.append(SaranBaris(kode_alat=kode_alat, test_id=t.id, test_kode=t.kode, faktor=Decimal(1)))
    return SaranMapping(mapping=mapping, tanpa_pemeriksaan=tanpa)
