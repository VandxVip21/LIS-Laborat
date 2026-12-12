import asyncio
from datetime import date

from lis.core.db import SessionLocal
from lis.services.penomoran import format_barcode, format_no_lab, format_no_rm_luar, nomor_berikutnya

HARI = date(2026, 12, 12)


def test_format():
    assert format_no_lab(HARI, 1) == "2612120001"
    assert format_no_rm_luar(HARI, 1) == "L2612120001"
    assert format_barcode("2612120001", 1) == "2612120001-01"


async def test_urut_per_hari(db):
    assert await nomor_berikutnya(db, "NO_LAB", HARI) == 1
    assert await nomor_berikutnya(db, "NO_LAB", HARI) == 2
    assert await nomor_berikutnya(db, "NO_LAB", date(2026, 12, 13)) == 1
    assert await nomor_berikutnya(db, "PASIEN_LUAR", HARI) == 1
    await db.commit()


async def test_serentak():
    async def satu():
        async with SessionLocal() as s:
            n = await nomor_berikutnya(s, "NO_LAB", HARI)
            await asyncio.sleep(0.01)
            await s.commit()
            return n

    hasil = await asyncio.gather(*(satu() for _ in range(20)))
    assert sorted(hasil) == list(range(1, 21))
