"""Temuan audit prioritas tinggi: hasil hanya dari tabung yang sudah diterima lab, laporan nilai kritis terikat
pada nilai yang dilaporkan, dan read back wajib untuk laporan lisan."""
from sqlalchemy import text

from tests.conftest import buat_order_uji, hasil_order, isi
from tests.test_hasil_alur import LAPOR, LENGKAP, _selesai


async def test_input_manual_ditolak_bila_tabung_belum_diterima_lab(masuk, db):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    hgb = (await hasil_order(a, o["id"]))["HGB"]["id"]
    kirim = {"entri": [{"hasil_id": hgb, "nilai": "12.4"}]}
    r = await a.post(f"/hasil/order/{o['id']}", json=kirim)
    assert r.status_code == 409 and r.json()["kode"] == "TABUNG_BELUM_DITERIMA" and r.json()["kode_tes"] == ["HGB"]
    assert (await hasil_order(a, o["id"]))["HGB"]["status"] == "KOSONG"
    edta = next(s["barcode"] for s in o["spesimen"] if s["tipe_kode"] == "EDTA")
    assert edta in r.json()["detail"]
    assert (await a.post("/spesimen/terima", json={"barcode": edta})).status_code == 200
    assert (await a.post(f"/hasil/order/{o['id']}", json=kirim)).status_code == 200


async def test_input_manual_tabung_pengganti_belum_diterima_ditolak(masuk):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    assert (await isi(a, o["id"], {"HGB": "12.4"})).status_code == 200
    edta = next(s["barcode"] for s in o["spesimen"] if s["tipe_kode"] == "EDTA")
    r = await a.post("/spesimen/tolak", json={"barcode": edta, "alasan": "HEMOLISIS"})
    assert r.status_code == 200, r.text
    hgb = (await hasil_order(a, o["id"]))["HGB"]["id"]
    r = await a.post(f"/hasil/order/{o['id']}", json={"entri": [{"hasil_id": hgb, "nilai": "12.4"}]})
    assert r.status_code == 409 and r.json()["kode"] == "TABUNG_BELUM_DITERIMA"


async def _terisi_kritis(masuk):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    assert (await isi(a, o["id"], LENGKAP)).status_code == 200
    plt = (await hasil_order(a, o["id"]))["PLT"]["id"]
    assert (await a.post(f"/hasil/{plt}/lapor-kritis", json=LAPOR)).status_code == 200
    return o, a, plt


async def test_nilai_kritis_diubah_wajib_dilapor_ulang(masuk, db):
    o, a, plt = await _terisi_kritis(masuk)
    assert (await isi(a, o["id"], {"PLT": "12"})).status_code == 200  # tetap LL, tetapi angkanya lain
    h = await hasil_order(a, o["id"])
    assert h["PLT"]["kritis_dilaporkan"] is False
    v = await masuk("ANALIS", "u_analis2")
    ids = [x["id"] for x in h.values()]
    r = await v.post("/hasil/verifikasi", json={"hasil_ids": ids})
    assert r.status_code == 409 and r.json()["kode"] == "KRITIS_BELUM_DILAPOR" and r.json()["kode_tes"] == ["PLT"]
    p = (await a.get("/hasil/peringatan")).json()
    assert p["kritis_belum_lapor"] == 1
    [x] = [x for x in (await a.get("/hasil/daftar", params={"tahap": "isi"})).json() if x["no_lab"] == o["no_lab"]]
    assert x["kritis_belum_lapor"] is True
    assert (await a.post(f"/hasil/{plt}/lapor-kritis", json=LAPOR)).status_code == 200
    assert (await v.post("/hasil/verifikasi", json={"hasil_ids": ids})).status_code == 200
    nilai = [r[0] for r in await db.execute(text("SELECT nilai FROM nilai_kritis_lapor ORDER BY id"))]
    assert nilai == ["18", "12"]


async def test_hasil_kritis_kembali_ke_nilai_yang_sudah_dilapor_tidak_perlu_lapor_lagi(masuk):
    o, a, plt = await _terisi_kritis(masuk)
    await isi(a, o["id"], {"PLT": "12"})
    await isi(a, o["id"], {"PLT": "18"})
    assert (await hasil_order(a, o["id"]))["PLT"]["kritis_dilaporkan"] is True


async def test_koreksi_ke_nilai_kritis_lain_wajib_sertakan_laporan(masuk):
    o, a, h, d = await _selesai(masuk)
    r = await d.post(f"/hasil/{h['PLT']['id']}/koreksi", json={"nilai": "12", "alasan": "Salah ketik"})
    assert r.status_code == 409 and r.json()["kode"] == "KRITIS_BELUM_DILAPOR"
    assert (await hasil_order(d, o["id"]))["PLT"]["nilai"] == "18"
    r = await d.post(f"/hasil/{h['PLT']['id']}/koreksi", json={"nilai": "12", "alasan": "Salah ketik", "lapor": LAPOR})
    assert r.status_code == 200, r.text
    assert (await hasil_order(d, o["id"]))["PLT"]["kritis_dilaporkan"] is True


async def test_read_back_wajib_untuk_laporan_lisan(masuk, db):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    await isi(a, o["id"], {"PLT": "18"})
    plt = (await hasil_order(a, o["id"]))["PLT"]["id"]
    for via in ("TELEPON", "LANGSUNG"):
        r = await a.post(f"/hasil/{plt}/lapor-kritis", json={**LAPOR, "via": via, "read_back": False})
        assert r.status_code == 409 and r.json()["kode"] == "READ_BACK_WAJIB", via
        r = await a.post(f"/hasil/{plt}/lapor-kritis", json={"dilaporkan_ke": "dr. Andi", "via": via})
        assert r.status_code == 409 and r.json()["kode"] == "READ_BACK_WAJIB", via
    assert (await db.execute(text("SELECT count(*) FROM nilai_kritis_lapor"))).scalar() == 0
    r = await a.post(f"/hasil/{plt}/lapor-kritis", json={"dilaporkan_ke": "Ruang ICU", "via": "SISTEM"})
    assert r.status_code == 200


async def test_koreksi_dengan_laporan_lisan_tanpa_read_back_ditolak(masuk):
    o, a, h, d = await _selesai(masuk)
    lapor = {**LAPOR, "read_back": False}
    r = await d.post(f"/hasil/{h['PLT']['id']}/koreksi", json={"nilai": "12", "alasan": "Salah ketik", "lapor": lapor})
    assert r.status_code == 409 and r.json()["kode"] == "READ_BACK_WAJIB"
