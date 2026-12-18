from tests.conftest import buat_order_uji, hasil_order, isi
from tests.test_hasil_alur import LAPOR


async def _order_valid(masuk, sebagian=False):
    s = await masuk("SAMPLING")
    o = await buat_order_uji(s, prioritas="CITO")
    a = await masuk("ANALIS")
    await isi(a, o["id"], {"HGB": "12.4", "WBC": "3,10", "HCT": "44.8", "PLT": "18", "GDS": "118"})
    h = await hasil_order(a, o["id"])
    v = await masuk("ANALIS", "u_analis2")
    await v.post(f"/hasil/{h['PLT']['id']}/lapor-kritis", json=LAPOR)
    assert (await v.post("/hasil/verifikasi", json={"hasil_ids": [x["id"] for x in h.values()]})).status_code == 200
    d = await masuk("DOKTER_PK")
    ids = [h["HGB"]["id"], h["PLT"]["id"]] if sebagian else [x["id"] for x in h.values()]
    assert (await d.post("/hasil/validasi", json={"hasil_ids": ids})).status_code == 200
    return o, s


async def test_label_tanpa_spesimen_ditolak(masuk):
    s = await masuk("SAMPLING")
    o = await buat_order_uji(s, prioritas="CITO")
    an = await masuk("ANALIS")
    await an.post("/spesimen/terima", json={"barcode": o["spesimen"][0]["barcode"]})
    await an.post("/spesimen/tolak", json={"barcode": o["spesimen"][0]["barcode"], "alasan": "HEMOLISIS"})
    r = await s.get(f"/cetak/label/{o['id']}")
    assert r.status_code == 200
    d = r.json()
    assert (d["label_lebar_mm"], d["label_tinggi_mm"]) == (50, 25)
    assert [x["barcode"] for x in d["label"]] == [o["no_lab"] + "-02", o["no_lab"] + "-03"]
    lbl = d["label"][0]
    assert lbl["nama"] == "Siti Aminah" and lbl["no_rm"] == "045821" and lbl["cito"] is True
    assert lbl["tipe_nama"] == "Serum" and lbl["tgl_lahir"] == "1972-03-15"


async def test_label_kasir_403(masuk):
    s = await masuk("SAMPLING")
    o = await buat_order_uji(s)
    assert (await (await masuk("KASIR")).get(f"/cetak/label/{o['id']}")).status_code == 403


async def test_cetak_hasil_belum_valid_409(masuk):
    s = await masuk("SAMPLING")
    o = await buat_order_uji(s)
    r = await s.get(f"/cetak/hasil/{o['id']}")
    assert r.status_code == 409 and r.json()["kode"] == "BELUM_ADA_HASIL_VALID"


async def test_cetak_hasil_sementara(masuk):
    o, s = await _order_valid(masuk, sebagian=True)
    d = (await s.get(f"/cetak/hasil/{o['id']}")).json()
    assert d["sementara"] is True
    assert [b["kode"] for k in d["kategori"] for b in k["baris"]] == ["HGB", "PLT"]


async def test_cetak_hasil_lengkap_dan_audit(masuk):
    o, s = await _order_valid(masuk)
    k = await masuk("KASIR")
    assert (await k.post(f"/order/{o['id']}/lunas")).status_code == 200  # kasir mencetak setelah lunas
    r = await k.get(f"/cetak/hasil/{o['id']}")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["sementara"] is False
    assert [k["nama"] for k in d["kategori"]] == ["Hematologi", "Kimia Klinik"]
    plt = next(b for b in d["kategori"][0]["baris"] if b["kode"] == "PLT")
    assert (plt["nilai"], plt["flag"], plt["rujukan_teks"], plt["satuan"]) == ("18", "LL", "150 - 400", "10^3/uL")
    assert d["validator"]["nama"] == "Pengguna DOKTER_PK" and d["validator"]["waktu"]
    assert d["order"]["no_lab"] == o["no_lab"] and d["pengaturan"]["rs_nama"]
    adm = await masuk("ADMIN")
    log = (await adm.get("/audit", params={"aksi": "CETAK_HASIL"})).json()
    assert log["total"] == 1 and log["data"][0]["ref_id"] == o["id"]
    assert log["data"][0]["user_nama"] == "Pengguna KASIR"


async def test_pengaturan_hanya_admin_ubah(masuk):
    a = await masuk("ANALIS")
    assert (await a.get("/pengaturan")).json()["label_lebar_mm"] == "50"
    assert (await a.put("/pengaturan", json={"rs_nama": "RS X"})).status_code == 403
    adm = await masuk("ADMIN")
    r = await adm.put("/pengaturan", json={"rs_nama": "RSUD Sehat", "label_lebar_mm": "60"})
    assert r.status_code == 200 and r.json()["rs_nama"] == "RSUD Sehat"
    assert (await a.get("/pengaturan")).json()["label_lebar_mm"] == "60"
    assert (await adm.put("/pengaturan", json={"tidak_dikenal": "x"})).status_code == 422
    assert (await adm.put("/pengaturan", json={"label_lebar_mm": "lebar"})).status_code == 422
    assert (await adm.put("/pengaturan", json={"rs_logo": "javascript:alert(1)"})).status_code == 422
    assert (await adm.put("/pengaturan", json={"rs_logo": "data:image/png;base64," + "A" * 300_000})).status_code == 422


async def test_audit_hanya_admin(masuk):
    a = await masuk("ANALIS")
    assert (await a.get("/audit")).status_code == 403
    adm = await masuk("ADMIN")
    d = (await adm.get("/audit", params={"per": 1})).json()
    assert d["total"] >= 2 and len(d["data"]) == 1 and d["data"][0]["aksi"] == "MASUK"
