"""Temuan audit T11: batas nilai mustahil dan delta check untuk menangkap salah ketik / salah sampel."""
from sqlalchemy import text

from tests.conftest import buat_order_uji, hasil_order, isi
from tests.test_hasil_alur import _selesai


async def test_nilai_di_luar_batas_mustahil_minta_konfirmasi(masuk, db):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    r = await isi(a, o["id"], {"HGB": "124", "WBC": "5"})
    assert r.status_code == 409 and r.json()["kode"] == "KONFIRMASI_NILAI" and r.json()["kode_tes"] == ["HGB"]
    assert "1–25" in r.json()["detail"] or "1-25" in r.json()["detail"]
    assert (await hasil_order(a, o["id"]))["WBC"]["nilai"] is None, "tidak ada yang tersimpan"
    h = await hasil_order(a, o["id"])
    r = await a.post(f"/hasil/order/{o['id']}", json={"entri": [
        {"hasil_id": h["HGB"]["id"], "nilai": "124", "konfirmasi": True}, {"hasil_id": h["WBC"]["id"], "nilai": "5"}]})
    assert r.status_code == 200
    detail = (await db.execute(text("SELECT detail FROM audit_log WHERE aksi='NILAI_DI_LUAR_BATAS'"))).scalar()
    assert detail == {"no_lab": o["no_lab"], "kode": ["HGB"]}


async def _order_kedua(masuk, hgb: str):
    o1, a, h1, d = await _selesai(masuk)  # HGB 12.4 tervalidasi untuk Siti
    o2 = await buat_order_uji(await masuk("SAMPLING"))
    an = await masuk("ANALIS")
    # Hasil lama: WBC 3.10, HCT 44.8, PLT 18. Hanya HGB yang berubah besar.
    await isi(an, o2["id"], {"HGB": hgb, "WBC": "3.2", "HCT": "42", "PLT": "21", "GDS": "100"})
    return o2, an, await hasil_order(an, o2["id"])


async def test_delta_check_menandai_perubahan_besar(masuk):
    o2, an, h = await _order_kedua(masuk, "7.5")
    assert h["HGB"]["delta"] is True and h["HGB"]["sebelumnya"]["nilai"] == "12.4"
    assert [k for k, x in h.items() if x["delta"]] == ["HGB"]


async def test_delta_kecil_tidak_ditandai(masuk):
    o2, an, h = await _order_kedua(masuk, "12.0")
    assert h["HGB"]["delta"] is False


async def test_verifikasi_dengan_delta_harus_ditinjau(masuk, db):
    o2, an, h = await _order_kedua(masuk, "7.5")
    v = await masuk("ANALIS", "u_analis2")
    ids = [x["id"] for x in h.values()]
    r = await v.post("/hasil/verifikasi", json={"hasil_ids": ids})
    assert r.status_code == 409 and r.json()["kode"] == "DELTA_CHECK" and r.json()["kode_tes"] == ["HGB"]
    r = await v.post("/hasil/verifikasi", json={"hasil_ids": ids, "delta_ditinjau": True})
    assert r.status_code == 200
    detail = (await db.execute(text("SELECT detail FROM audit_log WHERE aksi='VERIFIKASI_HASIL' "
                                    "ORDER BY id DESC LIMIT 1"))).scalar()
    assert detail["delta"] == ["HGB"]


async def test_batas_mustahil_dan_delta_bisa_diatur_admin(masuk):
    adm = await masuk("ADMIN")
    tes = {t["kode"]: t for t in (await adm.get("/master/pemeriksaan")).json()}
    hgb = tes["HGB"]
    angka = lambda v: None if v is None else float(v)  # noqa: E731
    assert (angka(hgb["batas_mustahil_min"]), angka(hgb["batas_mustahil_max"]), angka(hgb["delta_persen"]),
            hgb["delta_hari"]) == (1, 25, 20, 7)
    body = {k: v for k, v in hgb.items() if k not in ("id", "kategori_nama", "spesimen_kode", "anggota")}
    r = await adm.put(f"/master/pemeriksaan/{hgb['id']}", json={**body, "batas_mustahil_max": "30", "delta_persen": None})
    assert r.status_code == 200, r.text
    assert (angka(r.json()["batas_mustahil_max"]), r.json()["delta_persen"]) == (30, None)
