from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran, pengguna_aktif
from lis.core.db import get_db
from lis.core.errors import TidakValid
from lis.models import Pengaturan, User

router = APIRouter(prefix="/pengaturan", tags=["pengaturan"])

BAWAAN = {
    "rs_nama": "Laboratorium Klinik",
    "rs_alamat": "",
    "rs_telepon": "",
    "rs_logo": "",
    "lab_penanggung_jawab": "",
    "label_lebar_mm": "50",
    "label_tinggi_mm": "25",
}
ANGKA = {"label_lebar_mm", "label_tinggi_mm"}
MAKS_LOGO = 200 * 1024


async def semua(db: AsyncSession) -> dict[str, str]:
    tersimpan = {p.kunci: p.nilai or "" for p in (await db.execute(select(Pengaturan))).scalars()}
    return {k: tersimpan.get(k, v) for k, v in BAWAAN.items()}


def _cek(kunci: str, nilai: str) -> None:
    if kunci not in BAWAAN:
        raise TidakValid("PENGATURAN_TIDAK_DIKENAL", f"Pengaturan {kunci} tidak dikenal.")
    if kunci in ANGKA and not (nilai.isdigit() and 10 <= int(nilai) <= 200):
        raise TidakValid("PENGATURAN_TIDAK_VALID", f"{kunci} harus angka milimeter antara 10 dan 200.")
    if kunci == "rs_logo" and nilai:
        if not nilai.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/svg+xml;base64,")):
            raise TidakValid("PENGATURAN_TIDAK_VALID", "Logo harus gambar PNG, JPEG, atau SVG.")
        if len(nilai) > MAKS_LOGO * 4 // 3 + 64:
            raise TidakValid("PENGATURAN_TIDAK_VALID", "Ukuran logo maksimal 200 KB.")


@router.get("", response_model=dict[str, str])
async def ambil(db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    return await semua(db)


@router.put("", response_model=dict[str, str])
async def ubah(data: dict[str, str], db: AsyncSession = Depends(get_db), u: User = Depends(butuh_peran("ADMIN"))):
    for k, v in data.items():
        _cek(k, v.strip())
    for k, v in data.items():
        await db.merge(Pengaturan(kunci=k, nilai=v.strip()))
    await catat_audit(db, u.id, "UBAH_MASTER", "pengaturan", None, {"entitas": "pengaturan", "kunci": sorted(data)})
    await db.commit()
    return await semua(db)
