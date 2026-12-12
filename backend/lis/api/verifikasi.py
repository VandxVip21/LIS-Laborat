from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.db import get_db
from lis.core.errors import TidakDitemukan
from lis.services.dokumen import periksa

router = APIRouter(prefix="/verifikasi", tags=["verifikasi"])


class HasilVerifikasi(BaseModel):
    status: Literal["BERLAKU", "DIGANTI"]
    diterbitkan: datetime
    isi: dict


@router.get("/{kode}", response_model=HasilVerifikasi)
async def verifikasi(kode: str, db: AsyncSession = Depends(get_db)):
    """Publik, tanpa login: dipanggil dari QR di lembar hasil. Nama pasien disamarkan."""
    d = await periksa(db, kode)
    if d is None:
        raise TidakDitemukan("DOKUMEN_TIDAK_DIKENAL", "Dokumen tidak dikenal. Lembar hasil ini tidak diterbitkan oleh LIS kami.")
    return d
