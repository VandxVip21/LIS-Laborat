"""Pemeriksaan rantai hash audit_log (temuan audit T3)."""
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

_PERIKSA = text("""
SELECT a.urutan, a.hash, a.hash_sebelum,
       audit_hash_baris(a.hash_sebelum, a) AS hitung,
       lag(a.hash) OVER (ORDER BY a.urutan) AS hash_baris_sebelumnya,
       lag(a.urutan) OVER (ORDER BY a.urutan) AS urutan_sebelumnya
FROM audit_log a ORDER BY a.urutan
""")


async def periksa(db: AsyncSession) -> dict:
    """{jumlah, utuh, rusak_pada, hash_terakhir}. rusak_pada = urutan pertama yang isinya berubah,
    atau urutan yang hilang (baris dihapus)."""
    jumlah, rusak, terakhir = 0, None, None
    for urutan, h, sebelum, hitung, h_prev, u_prev in await db.execute(_PERIKSA):
        jumlah += 1
        terakhir = h
        if rusak is not None:
            continue
        harus_urutan = (u_prev or 0) + 1
        if urutan != harus_urutan:
            rusak = harus_urutan
        elif h != hitung or sebelum is not h_prev and sebelum != h_prev:
            rusak = urutan
    return {"jumlah": jumlah, "utuh": rusak is None, "rusak_pada": rusak, "hash_terakhir": terakhir}
