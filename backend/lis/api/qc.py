from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran
from lis.core.db import get_db
from lis.core.errors import TidakDitemukan
from lis.models import QcMaterial, User
from lis.schemas.qc import HasilTerdampak, MaterialBaca, MaterialTulis, QcBaca, QcInput
from lis.services import qc as svc

router = APIRouter(prefix="/qc", tags=["qc"])
lab = butuh_peran("ADMIN", "ANALIS", "DOKTER_PK")
admin = butuh_peran("ADMIN")


async def _baca(db: AsyncSession, id: int) -> dict:
    return next(m for m in await svc.daftar_material(db) if m["id"] == id)


@router.get("/material", response_model=list[MaterialBaca])
async def daftar(db: AsyncSession = Depends(get_db), _=Depends(lab)):
    return await svc.daftar_material(db)


@router.post("/material", response_model=MaterialBaca, status_code=201)
async def buat(data: MaterialTulis, db: AsyncSession = Depends(get_db), u: User = Depends(admin)):
    m = QcMaterial(**data.model_dump())
    db.add(m)
    await db.flush()
    await catat_audit(db, u.id, "UBAH_MASTER", "qc_material", m.id, {"entitas": "qc_material", "id": m.id})
    await db.commit()
    return await _baca(db, m.id)


@router.put("/material/{id}", response_model=MaterialBaca)
async def ubah(id: int, data: MaterialTulis, db: AsyncSession = Depends(get_db), u: User = Depends(admin)):
    m = await db.get(QcMaterial, id)
    if m is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Material QC tidak ditemukan.")
    for k, v in data.model_dump().items():
        setattr(m, k, v)
    await catat_audit(db, u.id, "UBAH_MASTER", "qc_material", id, {"entitas": "qc_material", "id": id})
    await db.commit()
    return await _baca(db, id)


@router.get("/hasil", response_model=list[QcBaca])
async def riwayat(material_id: int, db: AsyncSession = Depends(get_db), _=Depends(lab)):
    return await svc.riwayat(db, material_id)


@router.get("/hasil/{id}/hasil-pasien", response_model=list[HasilTerdampak])
async def hasil_pasien(id: int, db: AsyncSession = Depends(get_db), _=Depends(lab)):
    """Hasil pasien sejak QC terakhir yang lulus, untuk ditinjau setelah QC ditolak."""
    return await svc.hasil_pasien_terdampak(db, id)


@router.post("/hasil", response_model=QcBaca, status_code=201)
async def input_hasil(data: QcInput, db: AsyncSession = Depends(get_db), u: User = Depends(lab)):
    h = await svc.input_hasil(db, data, u)
    await db.commit()
    return (await svc.riwayat(db, h.qc_material_id, 1))[0]
