from sqlalchemy import select, text, update

from lis.core.waktu import hari_ini
from lis.models import AuditLog, Hasil
from tests.conftest import buat_order_uji, id_tes


async def _hasil(db, order_id):
    rows = await db.execute(text(
        "SELECT t.kode, h.status, s.barcode FROM hasil h JOIN lab_test t ON t.id=h.test_id "
        "LEFT JOIN spesimen s ON s.id=h.spesimen_id WHERE h.order_id=:o ORDER BY t.urutan_cetak"), {"o": order_id})
    return [tuple(r) for r in rows]


async def test_buat_order_dl_gds(masuk, db):
    c = await masuk("SAMPLING")
    o = await buat_order_uji(c, prioritas="CITO")
    no_lab = f"{hari_ini():%y%m%d}0001"
    assert o["no_lab"] == no_lab and o["no_order"] == "ORD" + no_lab
    assert o["status"] == "ORDER" and o["prioritas"] == "CITO" and o["sumber"] == "MANUAL"
    assert [(i["test_kode"], float(i["harga"])) for i in o["items"]] == [("DL", 85000), ("GDS", 25000)]
    assert float(o["total_harga"]) == 110000
    assert [(s["barcode"], s["tipe_kode"], s["status"]) for s in o["spesimen"]] == [
        (f"{no_lab}-01", "EDTA", "MENUNGGU"), (f"{no_lab}-02", "SERUM", "MENUNGGU")]
    assert o["pasien"]["nama"] == "Siti Aminah"
    assert await _hasil(db, o["id"]) == [
        ("HGB", "KOSONG", f"{no_lab}-01"), ("WBC", "KOSONG", f"{no_lab}-01"), ("HCT", "KOSONG", f"{no_lab}-01"),
        ("PLT", "KOSONG", f"{no_lab}-01"), ("GDS", "KOSONG", f"{no_lab}-02")]
    aksi = (await db.execute(select(AuditLog.aksi, AuditLog.ref_id).where(AuditLog.aksi == "BUAT_ORDER"))).all()
    assert aksi == [("BUAT_ORDER", o["id"])]


async def test_order_ganda_lewat_panel_409(masuk, db):
    await db.execute(text("UPDATE lab_test SET is_orderable=true WHERE kode='HGB'"))  # Hb boleh dipesan sendiri
    await db.commit()
    c = await masuk("SAMPLING")
    await buat_order_uji(c, kode=("GDS",))
    pid = (await c.get("/pasien", params={"q": "045821"})).json()[0]["id"]
    r = await c.post("/order", json={"pasien_id": pid, "test_ids": await id_tes(c, "DL", "HGB")})
    assert r.status_code == 409 and r.json()["kode"] == "PEMERIKSAAN_GANDA" and "HGB" in r.json()["detail"]
    r = await c.post("/order", json={"pasien_id": pid, "test_ids": await id_tes(c, "GDS", "GDS")})
    assert r.status_code == 409


async def test_parameter_tidak_bisa_dipesan_409(masuk):
    c = await masuk("SAMPLING")
    await buat_order_uji(c, kode=("GDS",))
    pid = (await c.get("/pasien", params={"q": "045821"})).json()[0]["id"]
    r = await c.post("/order", json={"pasien_id": pid, "test_ids": await id_tes(c, "HGB")})
    assert r.status_code == 409 and r.json()["kode"] == "TIDAK_BISA_DIPESAN"


async def test_order_tanpa_pemeriksaan_422(masuk):
    c = await masuk("SAMPLING")
    o = await buat_order_uji(c, kode=("GDS",))
    r = await c.post("/order", json={"pasien_id": o["pasien"]["id"], "test_ids": []})
    assert r.status_code == 422


async def test_no_lab_berurutan(masuk):
    c = await masuk("SAMPLING")
    a = await buat_order_uji(c, kode=("GDS",))
    b = await buat_order_uji(c, kode=("DL",))
    assert int(b["no_lab"]) == int(a["no_lab"]) + 1


async def test_batal_order_tanpa_hasil(masuk):
    c = await masuk("SAMPLING")
    o = await buat_order_uji(c)
    assert (await c.post(f"/order/{o['id']}/batal", json={"alasan": ""})).status_code == 422
    r = await c.post(f"/order/{o['id']}/batal", json={"alasan": "Pasien pulang"})
    assert r.status_code == 200
    assert r.json()["status"] == "BATAL" and r.json()["alasan_batal"] == "Pasien pulang"
    assert (await c.post(f"/order/{o['id']}/batal", json={"alasan": "lagi"})).status_code == 409


async def test_batal_order_ada_hasil_409(masuk, db):
    c = await masuk("SAMPLING")
    o = await buat_order_uji(c)
    await db.execute(update(Hasil).where(Hasil.order_id == o["id"]).values(status="DRAFT", nilai="1"))
    await db.commit()
    r = await c.post(f"/order/{o['id']}/batal", json={"alasan": "x"})
    assert r.status_code == 409 and r.json()["kode"] == "SUDAH_ADA_HASIL"


async def test_batal_item_gds(masuk, db):
    c = await masuk("SAMPLING")
    o = await buat_order_uji(c)
    gds = next(i for i in o["items"] if i["test_kode"] == "GDS")
    r = await c.post(f"/order/item/{gds['id']}/batal", json={"alasan": "Salah pilih"})
    assert r.status_code == 200, r.text
    d = r.json()
    assert float(d["total_harga"]) == 85000
    assert [i["status"] for i in d["items"]] == ["AKTIF", "BATAL"]
    assert [s["tipe_kode"] for s in d["spesimen"]] == ["EDTA"]
    assert [k for k, *_ in await _hasil(db, o["id"])] == ["HGB", "WBC", "HCT", "PLT"]


async def test_batal_item_terakhir_409(masuk):
    c = await masuk("SAMPLING")
    o = await buat_order_uji(c, kode=("GDS",))
    r = await c.post(f"/order/item/{o['items'][0]['id']}/batal", json={"alasan": "x"})
    assert r.status_code == 409 and r.json()["kode"] == "ITEM_TERAKHIR"


async def test_batal_item_ada_hasil_409(masuk, db):
    c = await masuk("SAMPLING")
    o = await buat_order_uji(c)
    await db.execute(text("UPDATE hasil SET status='DRAFT', nilai='12' WHERE order_id=:o AND test_id IN "
                          "(SELECT id FROM lab_test WHERE kode='HGB')"), {"o": o["id"]})
    await db.commit()
    dl = next(i for i in o["items"] if i["test_kode"] == "DL")
    assert (await c.post(f"/order/item/{dl['id']}/batal", json={"alasan": "x"})).status_code == 409


async def test_daftar_order_filter(masuk):
    c = await masuk("SAMPLING")
    a = await buat_order_uji(c, kode=("GDS",), prioritas="CITO")
    b = await buat_order_uji(c, kode=("DL",), pasien={"no_rm": "051233", "nama": "Budi Santoso", "jk": "L",
                                                       "tgl_lahir": "1988-07-02"})
    semua = (await c.get("/order")).json()
    assert [o["no_lab"] for o in semua] == [b["no_lab"], a["no_lab"]]
    assert [o["no_lab"] for o in (await c.get("/order", params={"prioritas": "CITO"})).json()] == [a["no_lab"]]
    assert [o["no_lab"] for o in (await c.get("/order", params={"q": "budi"})).json()] == [b["no_lab"]]
    assert [o["no_lab"] for o in (await c.get("/order", params={"q": a["no_lab"]})).json()] == [a["no_lab"]]
    assert (await c.get("/order", params={"status": "SELESAI"})).json() == []
    lain_hari = (await c.get("/order", params={"tanggal": "2020-01-01"})).json()
    assert lain_hari == []
    ringkas = semua[0]
    assert ringkas["pasien_nama"] == "Budi Santoso" and ringkas["no_rm"] == "051233"
    assert ringkas["pemeriksaan"] == "DL"


async def test_detail_order_404(masuk):
    c = await masuk("SAMPLING")
    assert (await c.get("/order/999")).status_code == 404


async def test_dokter_pk_tidak_boleh_buat_403(masuk):
    s = await masuk("SAMPLING")
    o = await buat_order_uji(s, kode=("GDS",))
    c = await masuk("DOKTER_PK")
    r = await c.post("/order", json={"pasien_id": o["pasien"]["id"], "test_ids": await id_tes(c, "GDS")})
    assert r.status_code == 403
    assert (await c.get(f"/order/{o['id']}")).status_code == 200
    assert (await c.post(f"/order/{o['id']}/batal", json={"alasan": "x"})).status_code == 403
