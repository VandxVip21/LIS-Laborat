from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.errors import AturanDilanggar
from lis.core.waktu import hari_ini
from lis.models import Pasien, User
from lis.services.penomoran import format_no_rm_luar, nomor_berikutnya


def umur_teks(tgl_lahir: date, pada: date) -> str:
    bulan = (pada.year - tgl_lahir.year) * 12 + pada.month - tgl_lahir.month
    if pada.day < tgl_lahir.day:
        bulan -= 1
    th, bl = divmod(bulan, 12)
    if th:
        return f"{th} th {bl} bl"
    if bl:
        y, m = divmod(tgl_lahir.month - 1 + bl, 12)
        try:
            awal = tgl_lahir.replace(year=tgl_lahir.year + y, month=m + 1)
        except ValueError:  # mis. 31 -> bulan 30 hari
            awal = date(tgl_lahir.year + y, m + 2, 1) if m < 11 else date(tgl_lahir.year + y + 1, 1, 1)
        return f"{bl} bl {(pada - awal).days} hr"
    return f"{(pada - tgl_lahir).days} hr"


async def daftar_pasien(db: AsyncSession, data, user: User) -> Pasien:
    d = data.model_dump(exclude={"luar"})
    if not d.get("no_rm"):
        d["no_rm"] = format_no_rm_luar(hari_ini(), await nomor_berikutnya(db, "PASIEN_LUAR", hari_ini()))
    elif (await db.execute(select(Pasien.id).where(Pasien.no_rm == d["no_rm"]))).first():
        raise AturanDilanggar("NO_RM_DIPAKAI", f"No. RM {d['no_rm']} sudah terdaftar atas pasien lain.")
    p = Pasien(**d)
    db.add(p)
    await db.flush()
    await catat_audit(db, user.id, "DAFTAR_PASIEN", "pasien", p.id)
    return p
