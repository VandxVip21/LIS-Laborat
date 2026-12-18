"""Dashboard lab, laporan TAT, dan laporan manajemen (manual Bab 28.2)."""
from datetime import date

from sqlalchemy import text

from tests.conftest import buat_order_uji
from tests.test_hasil_alur import _selesai

HARI = {"dari": date.today().isoformat(), "sampai": date.today().isoformat()}


async def test_dashboard_merangkum_hari_ini(masuk):
    o, a, h, d = await _selesai(masuk)
    await buat_order_uji(await masuk("SAMPLING"), ("GDS",), prioritas="CITO")
    r = await a.get("/laporan/dashboard")
    assert r.status_code == 200, r.text
    x = r.json()
    assert (x["order"]["total"], x["order"]["cito"]) == (2, 1)
    assert x["antrean"]["sampling"] == 1  # order CITO baru belum diambil sampelnya
    assert x["antrean"]["validasi"] == 0
    assert x["kritis"]["belum_lapor"] == 0
    assert x["tat"]["jumlah"] == 2 and x["tat"]["median_menit"] is not None
    assert set(x) >= {"tanggal", "order", "antrean", "kritis", "alat", "qc", "tat", "tolak"}


async def test_laporan_tat_per_pemeriksaan(masuk):
    o, a, h, d = await _selesai(masuk)
    r = await d.get("/laporan/tat", params=HARI)
    assert r.status_code == 200, r.text
    baris = {x["kode"]: x for x in r.json()}
    assert set(baris) == {"DL", "GDS"}
    dl = baris["DL"]
    assert dl["jumlah"] == 1 and dl["target_menit"] == 60
    assert dl["median_menit"] >= 0 and dl["dalam_target"] == 1 and dl["persen_dalam_target"] == 100


async def test_laporan_tat_menghitung_yang_lewat_target(masuk, db):
    o, a, h, d = await _selesai(masuk)
    await db.execute(text("UPDATE spesimen SET waktu_terima = waktu_terima - interval '3 hours' WHERE order_id=:o"),
                     {"o": o["id"]})
    await db.commit()
    dl = {x["kode"]: x for x in (await d.get("/laporan/tat", params=HARI)).json()}["DL"]
    assert dl["median_menit"] >= 180 and dl["dalam_target"] == 0 and dl["persen_dalam_target"] == 0


async def test_laporan_manajemen(masuk):
    o, a, h, d = await _selesai(masuk)
    o2 = await buat_order_uji(await masuk("SAMPLING"), ("GDS",))
    bc = o2["spesimen"][0]["barcode"]
    await a.post("/spesimen/terima", json={"barcode": bc})
    assert (await a.post("/spesimen/tolak", json={"barcode": bc, "alasan": "HEMOLISIS"})).status_code == 200
    r = await d.get("/laporan/manajemen", params=HARI)
    assert r.status_code == 200, r.text
    x = r.json()
    assert x["ringkasan"]["order"] == 2 and x["ringkasan"]["pasien"] == 1
    assert {v["kode"]: v["jumlah"] for v in x["volume"]} == {"DL": 1, "GDS": 2}
    assert x["per_bulan"] == [{"bulan": date.today().strftime("%Y-%m"), "order": 2, "pemeriksaan": 3}]
    assert x["penolakan"]["alasan"] == [{"alasan": "HEMOLISIS", "jumlah": 1}]
    assert x["penolakan"]["ditolak"] == 1 and x["penolakan"]["tabung"] == 3
    k = x["kritis"]
    assert (k["jumlah"], k["dilaporkan"], k["tepat_waktu"]) == (1, 1, 1)


async def test_hak_akses_laporan(masuk):
    assert (await (await masuk("KASIR")).get("/laporan/dashboard")).status_code == 403
    assert (await (await masuk("ANALIS")).get("/laporan/manajemen", params=HARI)).status_code == 403
    assert (await (await masuk("KOORDINATOR")).get("/laporan/tat", params=HARI)).status_code == 200
    r = await (await masuk("ADMIN")).get("/laporan/tat", params={"dari": "2026-12-10", "sampai": "2026-12-01"})
    assert r.status_code == 422
