"""Temuan audit T3: audit_log tidak bisa diubah/dihapus dan dilindungi rantai hash."""
import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from lis.core.db import engine
from tests.test_cli import _lis


async def _beberapa_aksi(masuk):
    adm = await masuk("ADMIN")
    await adm.put("/pengaturan", json={"rs_nama": "Lab Uji"})
    await adm.post("/auth/keluar")
    return await masuk("ADMIN")


async def _sql_pemilik(sql: str, **param):
    """Sebagai pemilik tabel: matikan pelindung, jalankan sql, nyalakan lagi (mensimulasikan penyusup)."""
    async with engine.begin() as conn:
        await conn.execute(text("ALTER TABLE audit_log DISABLE TRIGGER USER"))
        await conn.execute(text(sql), param)
        await conn.execute(text("ALTER TABLE audit_log ENABLE TRIGGER USER"))


@pytest.mark.parametrize("sql", [
    "UPDATE audit_log SET aksi = 'X'",
    "DELETE FROM audit_log",
    "TRUNCATE audit_log",
])
async def test_audit_log_tidak_bisa_diubah_atau_dihapus(masuk, sql):
    await _beberapa_aksi(masuk)
    with pytest.raises(DBAPIError, match="audit_log hanya boleh ditambah"):
        async with engine.begin() as conn:
            await conn.execute(text(sql))


async def test_rantai_hash_utuh(masuk, db):
    adm = await _beberapa_aksi(masuk)
    n = (await db.execute(text("SELECT count(*) FROM audit_log"))).scalar()
    r = await adm.get("/audit/integritas")
    assert r.status_code == 200
    d = r.json()
    assert d["utuh"] is True and d["jumlah"] == n and d["rusak_pada"] is None
    assert len(d["hash_terakhir"]) == 64
    pertama = (await db.execute(text("SELECT hash_sebelum FROM audit_log WHERE urutan = 1"))).scalar()
    assert pertama is None


async def test_perubahan_isi_terdeteksi(masuk):
    adm = await _beberapa_aksi(masuk)
    await _sql_pemilik("UPDATE audit_log SET ip_address = '10.0.0.9' WHERE urutan = 2")
    d = (await adm.get("/audit/integritas")).json()
    assert d["utuh"] is False and d["rusak_pada"] == 2


async def test_penghapusan_baris_terdeteksi(masuk):
    adm = await _beberapa_aksi(masuk)
    await _sql_pemilik("DELETE FROM audit_log WHERE urutan = 2")
    d = (await adm.get("/audit/integritas")).json()
    assert d["utuh"] is False and d["rusak_pada"] == 2


async def test_integritas_hanya_admin(masuk):
    a = await masuk("ANALIS")
    assert (await a.get("/audit/integritas")).status_code == 403


async def test_cli_cek_audit(masuk):
    await _beberapa_aksi(masuk)
    r = _lis("cek-audit")
    assert r.returncode == 0, r.stderr
    assert "utuh" in r.stdout
    await _sql_pemilik("UPDATE audit_log SET aksi = 'PALSU' WHERE urutan = 1")
    r = _lis("cek-audit")
    assert r.returncode == 1 and "urutan 1" in r.stdout
