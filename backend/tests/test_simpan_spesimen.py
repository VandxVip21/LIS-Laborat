"""Temuan audit T12: lokasi penyimpanan dan pemusnahan spesimen tercatat."""
from sqlalchemy import text

from tests.conftest import buat_order_uji


async def _diterima(masuk):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    bc = o["spesimen"][0]["barcode"]
    assert (await a.post("/spesimen/terima", json={"barcode": bc})).status_code == 200
    return o, a, bc


async def test_simpan_mencatat_lokasi(masuk, db):
    o, a, bc = await _diterima(masuk)
    r = await a.post("/spesimen/simpan", json={"barcode": bc.lower(), "lokasi": "Kulkas 2 / Rak B"})
    assert r.status_code == 200, r.text
    s = r.json()["spesimen"]
    assert s["lokasi_simpan"] == "Kulkas 2 / Rak B" and s["waktu_simpan"] is not None
    d = (await db.execute(text("SELECT detail FROM audit_log WHERE aksi='SIMPAN_SPESIMEN'"))).scalar()
    assert d == {"barcode": bc, "lokasi": "Kulkas 2 / Rak B"}
    [x] = (await a.get("/spesimen/penyimpanan")).json()
    assert (x["barcode"], x["lokasi_simpan"], x["no_lab"], x["boleh_dimusnahkan"]) == (bc, "Kulkas 2 / Rak B", o["no_lab"], False)


async def test_simpan_tabung_belum_diterima_409(masuk):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    r = await a.post("/spesimen/simpan", json={"barcode": o["spesimen"][0]["barcode"], "lokasi": "Rak A"})
    assert r.status_code == 409


async def test_musnahkan_sebelum_masa_simpan_ditolak(masuk):
    o, a, bc = await _diterima(masuk)
    await a.post("/spesimen/simpan", json={"barcode": bc, "lokasi": "Rak A"})
    r = await a.post("/spesimen/musnahkan", json={"barcode": bc})
    assert r.status_code == 409 and r.json()["kode"] == "BELUM_BOLEH_DIMUSNAHKAN"


async def test_musnahkan_setelah_masa_simpan(masuk, db):
    o, a, bc = await _diterima(masuk)
    await a.post("/spesimen/simpan", json={"barcode": bc, "lokasi": "Rak A"})
    await db.execute(text("UPDATE spesimen SET waktu_terima = now() - interval '8 days' WHERE barcode=:b"), {"b": bc})
    await db.execute(text("UPDATE lab_order SET status='SELESAI' WHERE id=:o"), {"o": o["id"]})
    await db.commit()
    [x] = (await a.get("/spesimen/penyimpanan", params={"jatuh_tempo": True})).json()
    assert x["boleh_dimusnahkan"] is True
    r = await a.post("/spesimen/musnahkan", json={"barcode": bc})
    assert r.status_code == 200 and r.json()["spesimen"]["waktu_musnah"] is not None
    assert (await a.get("/spesimen/penyimpanan")).json() == []
    assert (await a.post("/spesimen/musnahkan", json={"barcode": bc})).status_code == 409
    assert (await a.post("/spesimen/simpan", json={"barcode": bc, "lokasi": "Rak C"})).status_code == 409
    assert (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='MUSNAH_SPESIMEN'"))).scalar() == 1


async def test_order_belum_selesai_tidak_boleh_dimusnahkan_walau_lama(masuk, db):
    o, a, bc = await _diterima(masuk)
    await db.execute(text("UPDATE spesimen SET waktu_terima = now() - interval '30 days' WHERE barcode=:b"), {"b": bc})
    await db.commit()
    r = await a.post("/spesimen/musnahkan", json={"barcode": bc})
    assert r.status_code == 409 and "belum selesai" in r.json()["detail"]
