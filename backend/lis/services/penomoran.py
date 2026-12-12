from datetime import date
from typing import Literal

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from lis.models import NomorUrut

JenisNomor = Literal["NO_LAB", "PASIEN_LUAR"]


async def nomor_berikutnya(db: AsyncSession, jenis: JenisNomor, tanggal: date) -> int:
    """Nomor urut harian. Upsert atomik: baris terkunci sampai transaksi pemanggil selesai,
    jadi dua transaksi serentak tidak pernah mendapat nomor yang sama."""
    q = (
        insert(NomorUrut)
        .values(jenis=jenis, tanggal=tanggal, terakhir=1)
        .on_conflict_do_update(
            index_elements=[NomorUrut.jenis, NomorUrut.tanggal],
            set_={"terakhir": NomorUrut.terakhir + 1},
        )
        .returning(NomorUrut.terakhir)
    )
    return (await db.execute(q)).scalar_one()


def format_no_lab(tanggal: date, urut: int) -> str:
    return f"{tanggal:%y%m%d}{urut:04d}"


def format_no_rm_luar(tanggal: date, urut: int) -> str:
    return f"L{format_no_lab(tanggal, urut)}"


def format_barcode(no_lab: str, ke: int) -> str:
    return f"{no_lab}-{ke:02d}"
