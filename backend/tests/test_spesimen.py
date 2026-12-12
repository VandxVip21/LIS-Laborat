from sqlalchemy import text

from tests.conftest import buat_order_uji


async def _siap(masuk, **kw):
    s = await masuk("SAMPLING")
    o = await buat_order_uji(s, **kw)
    return s, o, [x["barcode"] for x in o["spesimen"]]


async def test_ambil_ubah_status_order(masuk):
    s, o, (b1, b2) = await _siap(masuk)
    r = await s.post("/spesimen/ambil", json={"barcode": b1})
    assert r.status_code == 200, r.text
    d = r.json()["spesimen"]
    assert d["status"] == "DIAMBIL" and d["waktu_ambil"] and d["order_status"] == "SAMPLING"
    assert d["pasien_nama"] == "Siti Aminah"


async def test_barcode_spasi_dan_huruf_kecil(masuk):
    s, o, (b1, _) = await _siap(masuk)
    r = await s.post("/spesimen/ambil", json={"barcode": f" {b1.lower()}\r\n"})
    assert r.status_code == 200 and r.json()["spesimen"]["barcode"] == b1
    assert (await s.get(f"/spesimen/{b1.lower()} ")).status_code == 200


async def test_terima_semua_order_diterima(masuk):
    s, o, (b1, b2) = await _siap(masuk)
    a = await masuk("ANALIS")
    await s.post("/spesimen/ambil", json={"barcode": b1})
    r = await a.post("/spesimen/terima", json={"barcode": b1})
    assert r.json()["spesimen"]["status"] == "DITERIMA" and r.json()["spesimen"]["order_status"] == "SAMPLING"
    r = await a.post("/spesimen/terima", json={"barcode": b2})  # langsung terima tanpa scan ambil
    sp = r.json()["spesimen"]
    assert sp["status"] == "DITERIMA" and sp["waktu_ambil"] and sp["order_status"] == "DITERIMA"


async def test_tolak_buat_pengganti(masuk, db):
    s, o, (b1, b2) = await _siap(masuk)
    a = await masuk("ANALIS")
    for b in (b1, b2):
        await a.post("/spesimen/terima", json={"barcode": b})
    assert (await a.post("/spesimen/tolak", json={"barcode": b1, "alasan": "NGAWUR"})).status_code == 422
    assert (await a.post("/spesimen/tolak", json={"barcode": b1, "alasan": "LAINNYA"})).status_code == 422
    r = await a.post("/spesimen/tolak", json={"barcode": b1, "alasan": "HEMOLISIS"})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["spesimen"]["status"] == "DITOLAK" and d["spesimen"]["alasan_tolak"] == "HEMOLISIS"
    assert d["pengganti"]["barcode"] == o["no_lab"] + "-03" and d["pengganti"]["status"] == "MENUNGGU"
    assert d["pengganti"]["tipe_kode"] == "EDTA" and d["pengganti"]["order_status"] == "SAMPLING"
    pindah = (await db.execute(text(
        "SELECT DISTINCT s.barcode FROM hasil h JOIN spesimen s ON s.id=h.spesimen_id JOIN lab_test t ON t.id=h.test_id "
        "WHERE h.order_id=:o AND t.kode='HGB'"), {"o": o["id"]})).scalars().all()
    assert pindah == [o["no_lab"] + "-03"]
    r = await a.post("/spesimen/terima", json={"barcode": o["no_lab"] + "-03"})
    assert r.json()["spesimen"]["order_status"] == "DITERIMA"


async def test_tolak_mengosongkan_hasil_draft(masuk, db):
    s, o, (b1, b2) = await _siap(masuk)
    a = await masuk("ANALIS")
    await a.post("/spesimen/terima", json={"barcode": b1})
    await db.execute(text("UPDATE hasil SET status='DRAFT', nilai='12' WHERE order_id=:o"), {"o": o["id"]})
    await db.commit()
    r = await a.post("/spesimen/tolak", json={"barcode": b1, "alasan": "LAINNYA", "keterangan": "beku"})
    assert r.status_code == 200 and r.json()["spesimen"]["alasan_tolak"] == "LAINNYA: beku"
    rows = (await db.execute(text(
        "SELECT t.kode, h.status, h.nilai FROM hasil h JOIN lab_test t ON t.id=h.test_id WHERE h.order_id=:o "
        "ORDER BY t.urutan_cetak"), {"o": o["id"]})).all()
    assert [tuple(r) for r in rows] == [("HGB", "KOSONG", None), ("WBC", "KOSONG", None), ("HCT", "KOSONG", None),
                                        ("PLT", "KOSONG", None), ("GDS", "DRAFT", "12")]
    assert (await db.execute(text("SELECT count(*) FROM hasil_riwayat"))).scalar() == 4


async def test_tolak_hasil_terverifikasi_409(masuk, db):
    s, o, (b1, _) = await _siap(masuk)
    a = await masuk("ANALIS")
    await a.post("/spesimen/terima", json={"barcode": b1})
    await db.execute(text("UPDATE hasil SET status='VERIFIKASI', nilai='1' WHERE order_id=:o"), {"o": o["id"]})
    await db.commit()
    r = await a.post("/spesimen/tolak", json={"barcode": b1, "alasan": "HEMOLISIS"})
    assert r.status_code == 409


async def test_barcode_tak_dikenal_404(masuk):
    a = await masuk("ANALIS")
    r = await a.post("/spesimen/terima", json={"barcode": "9999999999-01"})
    assert r.status_code == 404 and r.json()["kode"] == "BARCODE_TIDAK_DIKENAL"
    assert (await a.get("/spesimen/9999999999-01")).status_code == 404


async def test_ambil_dua_kali_409(masuk):
    s, o, (b1, _) = await _siap(masuk)
    await s.post("/spesimen/ambil", json={"barcode": b1})
    r = await s.post("/spesimen/ambil", json={"barcode": b1})
    assert r.status_code == 409 and r.json()["kode"] == "STATUS_TIDAK_SESUAI"


async def test_order_batal_409(masuk):
    s, o, (b1, _) = await _siap(masuk)
    await s.post(f"/order/{o['id']}/batal", json={"alasan": "x"})
    r = await s.post("/spesimen/ambil", json={"barcode": b1})
    assert r.status_code == 409 and r.json()["kode"] == "ORDER_BATAL"


async def test_daftar_sampling_cito_dulu(masuk):
    s = await masuk("SAMPLING")
    a = await buat_order_uji(s, kode=("GDS",))
    b = await buat_order_uji(s, kode=("DL",), prioritas="CITO")
    d = (await s.get("/sampling/daftar")).json()
    assert [x["no_lab"] for x in d] == [b["no_lab"], a["no_lab"]]
    assert d[0]["spesimen"][0]["barcode"] == b["no_lab"] + "-01"
    an = await masuk("ANALIS")
    await an.post("/spesimen/terima", json={"barcode": a["no_lab"] + "-01"})
    assert [x["no_lab"] for x in (await s.get("/sampling/daftar")).json()] == [b["no_lab"]]


async def test_kasir_tidak_boleh_terima_403(masuk):
    s, o, (b1, _) = await _siap(masuk)
    k = await masuk("KASIR")
    assert (await k.post("/spesimen/terima", json={"barcode": b1})).status_code == 403
    assert (await s.post("/spesimen/terima", json={"barcode": b1})).status_code == 403
