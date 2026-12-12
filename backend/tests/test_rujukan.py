from datetime import date

from sqlalchemy import select

from lis.models import LabTest, NilaiRujukan
from lis.services.rujukan import pilih_rujukan, umur_hari


async def _id(db, kode):
    return (await db.execute(select(LabTest.id).where(LabTest.kode == kode))).scalar_one()


def test_umur_hari():
    assert umur_hari(date(1972, 3, 15), date(1972, 3, 16)) == 1
    assert umur_hari(date(2026, 12, 12), date(2026, 12, 12)) == 0


async def test_pilih_jk_spesifik(db):
    r = await pilih_rujukan(db, await _id(db, "HGB"), "P", 54 * 365)
    assert r.jk == "P" and r.teks_rujukan == "12.0 - 15.0"


async def test_pilih_semua_jk(db):
    r = await pilih_rujukan(db, await _id(db, "WBC"), "L", 1000)
    assert r.jk == "S"


async def test_rentang_umur_tersempit(db):
    wbc = await _id(db, "WBC")
    db.add(NilaiRujukan(test_id=wbc, jk="S", umur_min_hari=0, umur_max_hari=365, teks_rujukan="bayi"))
    await db.flush()
    assert (await pilih_rujukan(db, wbc, "L", 100)).teks_rujukan == "bayi"
    assert (await pilih_rujukan(db, wbc, "L", 1000)).teks_rujukan == "4.0 - 10.0"


async def test_umur_di_luar_rentang(db):
    assert await pilih_rujukan(db, await _id(db, "WBC"), "L", 60000) is None
