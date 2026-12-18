from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from fastapi.encoders import jsonable_encoder
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran, ip_dari, pengguna_aktif
from lis.core.db import get_db
from lis.core.errors import TidakDitemukan
from lis.models import Hasil, LabOrder, LabTest, Pasien, User
from pydantic import BaseModel

from lis.schemas.pasien import Gabung, PasienBaca, PasienBaru, PasienLengkap, PasienUbah
from lis.services.pasien import daftar_pasien, gabung, kemungkinan_ganda

router = APIRouter(prefix="/pasien", tags=["pasien"])
registrasi = butuh_peran("ADMIN", "SAMPLING", "ANALIS", "KASIR")


@router.get("", response_model=list[PasienBaca])
async def cari(q: str = "", db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    q = q.strip()
    if not q:
        return []
    stmt = (select(Pasien).where(or_(Pasien.no_rm == q, Pasien.nik == q, Pasien.nama.ilike(f"%{q}%")),
                                 Pasien.digabung_ke.is_(None))
            .order_by(Pasien.nama).limit(20))
    return (await db.execute(stmt)).scalars().all()


class KelompokGanda(BaseModel):
    pasien: list[PasienBaca]


@router.get("/kemungkinan-ganda", response_model=list[KelompokGanda])
async def ganda(db: AsyncSession = Depends(get_db), _=Depends(butuh_peran("ADMIN"))):
    """Pasien yang kemungkinan orang yang sama (NIK sama, atau nama + tanggal lahir sama) untuk digabung admin."""
    return [KelompokGanda(pasien=g) for g in await kemungkinan_ganda(db)]


async def _pasien(db: AsyncSession, id: int) -> Pasien:
    p = await db.get(Pasien, id)
    if p is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Pasien tidak ditemukan.")
    return p


@router.get("/{id}", response_model=PasienLengkap)
async def ambil(id: int, request: Request, db: AsyncSession = Depends(get_db), u: User = Depends(registrasi)):
    p = await _pasien(db, id)
    await catat_audit(db, u.id, "LIHAT_PASIEN", "pasien", id, ip=ip_dari(request))
    await db.commit()
    return p


@router.get("/{id}/ekspor")
async def ekspor(id: int, request: Request, db: AsyncSession = Depends(get_db), u: User = Depends(butuh_peran("ADMIN"))):
    """Seluruh data seorang pasien (identitas, order, hasil) untuk permintaan subjek data (UU PDP, temuan T13)."""
    p = await _pasien(db, id)
    order = []
    for o in (await db.execute(select(LabOrder).where(LabOrder.pasien_id == id).order_by(LabOrder.tgl_order))).scalars():
        hasil = (await db.execute(
            select(Hasil, LabTest).join(LabTest, LabTest.id == Hasil.test_id).where(Hasil.order_id == o.id)
            .order_by(LabTest.urutan_cetak, LabTest.id))).all()
        order.append({
            "no_lab": o.no_lab, "tgl_order": o.tgl_order, "tgl_selesai": o.tgl_selesai, "status": o.status,
            "diagnosa_klinis": o.diagnosa_klinis,
            "hasil": [{"kode": t.kode, "nama": t.nama, "loinc": t.loinc_code, "nilai": h.nilai, "satuan": h.satuan,
                       "flag": h.flag, "rujukan": h.rujukan_teks, "status": h.status, "revisi": h.revisi,
                       "divalidasi": h.validated_at} for h, t in hasil],
        })
    await catat_audit(db, u.id, "EKSPOR_PASIEN", "pasien", id, {"no_rm": p.no_rm}, ip_dari(request))
    await db.commit()
    isi = {"pasien": PasienLengkap.model_validate(p).model_dump(), "order": order}
    return JSONResponse(jsonable_encoder(isi), headers={
        "Content-Disposition": f'attachment; filename="data-pasien-{p.no_rm}.json"'})


@router.post("", response_model=PasienLengkap, status_code=201)
async def buat(data: PasienBaru, db: AsyncSession = Depends(get_db), u: User = Depends(registrasi)):
    p = await daftar_pasien(db, data, u)
    await db.commit()
    return p


@router.post("/{id}/gabung", response_model=PasienBaca)
async def gabungkan(id: int, data: Gabung, db: AsyncSession = Depends(get_db), u: User = Depends(butuh_peran("ADMIN"))):
    """Gabungkan pasien ganda {id} ke pasien utama ke_id: semua ordernya pindah, data lama disimpan untuk audit."""
    p = await gabung(db, id, data.ke_id, data.alasan, u)
    await db.commit()
    await db.refresh(p)
    return p


@router.put("/{id}", response_model=PasienLengkap)
async def ubah(id: int, data: PasienUbah, db: AsyncSession = Depends(get_db), u: User = Depends(registrasi)):
    p = await _pasien(db, id)
    lama = (p.jk, p.tgl_lahir)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    await catat_audit(db, u.id, "UBAH_PASIEN", "pasien", id)
    if (p.jk, p.tgl_lahir) != lama:  # rujukan bergantung jenis kelamin dan umur
        from lis.services.hasil import hitung_ulang_flag_pasien

        await hitung_ulang_flag_pasien(db, p.id, u)
    await db.commit()
    await db.refresh(p)
    return p
