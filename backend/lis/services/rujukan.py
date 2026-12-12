from datetime import date

from sqlalchemy import case, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.models import NilaiRujukan


def umur_hari(tgl_lahir: date, pada: date) -> int:
    return (pada - tgl_lahir).days


async def pilih_rujukan(db: AsyncSession, test_id: int, jk: str, umur: int) -> NilaiRujukan | None:
    """Sama dengan referenceFor di src/services/labService.js: jk persis didahulukan dari 'S',
    lalu rentang umur tersempit."""
    q = (
        select(NilaiRujukan)
        .where(
            NilaiRujukan.test_id == test_id,
            NilaiRujukan.jk.in_([jk, "S"]),
            NilaiRujukan.umur_min_hari <= umur,
            NilaiRujukan.umur_max_hari >= umur,
        )
        .order_by(case((NilaiRujukan.jk == "S", 1), else_=0), NilaiRujukan.umur_max_hari - NilaiRujukan.umur_min_hari)
        .limit(1)
    )
    return (await db.execute(q)).scalar_one_or_none()
