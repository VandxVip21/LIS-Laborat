"""Temuan audit T7: lembar hasil final bisa diverifikasi keasliannya lewat kode QR."""
from sqlalchemy import text

from tests.test_cetak import _order_valid


async def test_cetak_final_menerbitkan_dokumen_sekali(masuk, db):
    o, s = await _order_valid(masuk)
    r1 = (await s.get(f"/cetak/hasil/{o['id']}")).json()
    r2 = (await s.get(f"/cetak/hasil/{o['id']}")).json()
    assert len(r1["dokumen"]["kode"]) >= 20
    assert r1["dokumen"]["kode"] == r2["dokumen"]["kode"], "cetak ulang isi yang sama memakai dokumen yang sama"
    assert (await db.execute(text("SELECT count(*) FROM dokumen_hasil"))).scalar() == 1


async def test_cetak_sementara_tanpa_dokumen(masuk):
    o, s = await _order_valid(masuk, sebagian=True)
    r = (await s.get(f"/cetak/hasil/{o['id']}")).json()
    assert r["sementara"] is True and r["dokumen"] is None


async def test_verifikasi_publik_tanpa_login(masuk, client):
    o, s = await _order_valid(masuk)
    kode = (await s.get(f"/cetak/hasil/{o['id']}")).json()["dokumen"]["kode"]
    r = await client.get(f"/verifikasi/{kode}")
    assert r.status_code == 200
    d = r.json()
    assert d["status"] == "BERLAKU" and d["isi"]["no_lab"] == o["no_lab"]
    assert d["isi"]["pasien"]["nama"] == "Si** Am****", "nama disamarkan di halaman publik"
    hasil = {h["kode"]: h for h in d["isi"]["hasil"]}
    assert (hasil["PLT"]["nilai"], hasil["PLT"]["flag"]) == ("18", "LL")
    assert d["isi"]["validator"]["nama"] == "Pengguna DOKTER_PK"


async def test_setelah_koreksi_dokumen_lama_dinyatakan_diganti(masuk, client):
    o, s = await _order_valid(masuk)
    lama = (await s.get(f"/cetak/hasil/{o['id']}")).json()["dokumen"]["kode"]
    d = await masuk("DOKTER_PK")
    hid = (await d.get(f"/hasil/order/{o['id']}")).json()
    hgb = [h for h in hid if h["kode"] == "HGB"][0]["id"]
    assert (await d.post(f"/hasil/{hgb}/koreksi", json={"nilai": "11.9", "alasan": "Salah ketik"})).status_code == 200
    v = (await client.get(f"/verifikasi/{lama}")).json()
    assert v["status"] == "DIGANTI"
    baru = (await s.get(f"/cetak/hasil/{o['id']}")).json()["dokumen"]["kode"]
    assert baru != lama
    assert (await client.get(f"/verifikasi/{baru}")).json()["status"] == "BERLAKU"


async def test_kode_tidak_dikenal_404(client):
    r = await client.get("/verifikasi/kode-palsu-0000000000000")
    assert r.status_code == 404
