"""Temuan audit T5 (akses data pasien) dan T13 (ekspor data untuk hak subjek data)."""
from sqlalchemy import text

from tests.conftest import SITI, buat_order_uji, hasil_order, isi


async def _aksi(db, aksi):
    return (await db.execute(text("SELECT detail FROM audit_log WHERE aksi=:a ORDER BY id"), {"a": aksi})).scalars().all()


async def _siti(masuk):
    s = await masuk("SAMPLING")
    r = await s.post("/pasien", json={**SITI, "no_hp": "081234567890", "alamat": "Jl. Mawar 1"})
    assert r.status_code == 201
    assert r.json()["nik"] == SITI["nik"], "petugas registrasi melihat data yang baru diketiknya"
    return s, r.json()["id"]


async def test_hasil_cari_menyamarkan_nik_dan_no_hp(masuk):
    s, pid = await _siti(masuk)
    for c in (s, await masuk("DOKTER_PK"), await masuk("KASIR")):
        p = (await c.get("/pasien", params={"q": SITI["nik"]})).json()[0]
        assert p["nik"] == "3279********0001"
        assert p["no_hp"] == "********7890"


async def test_detail_pasien_lengkap_hanya_petugas_registrasi_dan_tercatat(masuk, db):
    s, pid = await _siti(masuk)
    r = await s.get(f"/pasien/{pid}")
    assert r.status_code == 200 and r.json()["nik"] == SITI["nik"] and r.json()["no_hp"] == "081234567890"
    assert await _aksi(db, "LIHAT_PASIEN") == [None]
    d = await masuk("DOKTER_PK")
    assert (await d.get(f"/pasien/{pid}")).status_code == 403


async def test_detail_order_menyamarkan_nik(masuk):
    s, pid = await _siti(masuk)
    o = await buat_order_uji(s)
    p = (await s.get(f"/order/{o['id']}")).json()["pasien"]
    assert p["nik"] == "3279********0001"


async def test_membuka_hasil_tercatat(masuk, db):
    s, pid = await _siti(masuk)
    o = await buat_order_uji(s)
    a = await masuk("ANALIS")
    await hasil_order(a, o["id"])
    assert await _aksi(db, "LIHAT_HASIL") == [{"no_lab": o["no_lab"]}]


async def test_ekspor_data_pasien_oleh_admin(masuk, db):
    s, pid = await _siti(masuk)
    o = await buat_order_uji(s)
    await isi(await masuk("ANALIS"), o["id"], {"HGB": "12.4"})
    adm = await masuk("ADMIN")
    r = await adm.get(f"/pasien/{pid}/ekspor")
    assert r.status_code == 200
    assert "attachment" in r.headers["content-disposition"]
    d = r.json()
    assert d["pasien"]["nik"] == SITI["nik"] and d["pasien"]["no_rm"] == SITI["no_rm"]
    [order] = d["order"]
    assert order["no_lab"] == o["no_lab"]
    hgb = [h for h in order["hasil"] if h["kode"] == "HGB"][0]
    assert (hgb["nilai"], hgb["status"]) == ("12.4", "DRAFT")
    assert await _aksi(db, "EKSPOR_PASIEN") == [{"no_rm": SITI["no_rm"]}]
    assert (await s.get(f"/pasien/{pid}/ekspor")).status_code == 403
