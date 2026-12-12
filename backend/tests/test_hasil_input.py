from sqlalchemy import text

from tests.conftest import buat_order_uji, hasil_order, isi


async def _order(masuk, **kw):
    s = await masuk("SAMPLING")
    o = await buat_order_uji(s, **kw)
    return o, await masuk("ANALIS")


async def test_input_flag_dan_snapshot(masuk, db):
    o, a = await _order(masuk)
    r = await isi(a, o["id"], {"HGB": "12.4", "PLT": "18", "WBC": "3,10", "HCT": "44.8", "GDS": "118"})
    assert r.status_code == 200, r.text
    h = {x["kode"]: x for x in r.json()}
    assert (h["HGB"]["nilai"], h["HGB"]["flag"], h["HGB"]["rujukan_teks"], h["HGB"]["satuan"]) == (
        "12.4", "N", "12.0 - 15.0", "g/dL")
    assert (h["PLT"]["nilai"], h["PLT"]["flag"]) == ("18", "LL")
    assert (h["WBC"]["nilai"], h["WBC"]["flag"]) == ("3.10", "L")
    assert (h["HCT"]["flag"], h["GDS"]["flag"]) == ("H", "N")
    assert all(x["status"] == "DRAFT" and x["sumber"] == "MANUAL" for x in h.values())
    assert h["HGB"]["input_by_nama"] == "Pengguna ANALIS"
    assert [x["kode"] for x in r.json()] == ["HGB", "WBC", "HCT", "PLT", "GDS"]
    assert r.json()[0]["kategori"] == "Hematologi"
    st = (await db.execute(text("SELECT status FROM lab_order WHERE id=:o"), {"o": o["id"]})).scalar()
    assert st == "PROSES"


async def test_nilai_bukan_angka_422(masuk):
    o, a = await _order(masuk)
    for salah in ("hemolisis", "12..4"):
        r = await isi(a, o["id"], {"HGB": salah})
        assert r.status_code == 422 and "HGB" in r.json()["detail"]
    assert (await hasil_order(a, o["id"]))["HGB"]["status"] == "KOSONG"


async def test_prefix_kurang_dari(masuk):
    o, a = await _order(masuk)
    r = await isi(a, o["id"], {"WBC": "<0.1"})
    assert r.status_code == 200
    w = (await hasil_order(a, o["id"]))["WBC"]
    assert w["nilai"] == "<0.10" and w["flag"] == "LL"


async def test_tanpa_rujukan_flag_kosong(masuk, db):
    await db.execute(text("DELETE FROM nilai_rujukan WHERE test_id=(SELECT id FROM lab_test WHERE kode='HCT')"))
    await db.commit()
    o, a = await _order(masuk)
    assert (await isi(a, o["id"], {"HCT": "44.8"})).status_code == 200
    h = (await hasil_order(a, o["id"]))["HCT"]
    assert h["nilai"] == "44.8" and h["flag"] is None and h["rujukan_teks"] is None and h["status"] == "DRAFT"


async def test_hasil_terverifikasi_tidak_bisa_diubah_409(masuk, db):
    o, a = await _order(masuk)
    await isi(a, o["id"], {"HGB": "12.4", "WBC": "5"})
    await db.execute(text("UPDATE hasil SET status='VERIFIKASI' WHERE order_id=:o AND test_id=(SELECT id FROM lab_test "
                          "WHERE kode='HGB')"), {"o": o["id"]})
    await db.commit()
    r = await isi(a, o["id"], {"HGB": "13.0", "WBC": "6"})
    assert r.status_code == 409 and r.json()["kode"] == "HASIL_TERKUNCI"
    h = await hasil_order(a, o["id"])
    assert (h["HGB"]["nilai"], h["WBC"]["nilai"]) == ("12.4", "5.00")


async def test_ubah_nilai_menulis_riwayat(masuk, db):
    o, a = await _order(masuk)
    await isi(a, o["id"], {"HGB": "12.4"})
    await isi(a, o["id"], {"HGB": "12.4"})  # nilai sama: tidak ada riwayat
    await isi(a, o["id"], {"HGB": "13.1"})
    rows = (await db.execute(text("SELECT nilai_lama, nilai_baru FROM hasil_riwayat"))).all()
    assert [tuple(r) for r in rows] == [("12.4", "13.1")]
    await isi(a, o["id"], {"HGB": ""})
    assert (await hasil_order(a, o["id"]))["HGB"]["status"] == "KOSONG"


async def test_ubah_hasil_alat_tanpa_alasan_409(masuk, db):
    o, a = await _order(masuk)
    await db.execute(text("UPDATE hasil SET status='DRAFT', nilai='12.4', nilai_numerik=12.4, sumber='ALAT' "
                          "WHERE order_id=:o AND test_id=(SELECT id FROM lab_test WHERE kode='HGB')"), {"o": o["id"]})
    await db.commit()
    r = await isi(a, o["id"], {"HGB": "13.0"})
    assert r.status_code == 409 and r.json()["kode"] == "ALASAN_WAJIB" and r.json()["kode_tes"] == ["HGB"]
    r = await isi(a, o["id"], {"HGB": "13.0"}, alasan="Ulang manual, alat error")
    assert r.status_code == 200
    alasan = (await db.execute(text("SELECT alasan FROM hasil_riwayat"))).scalar()
    assert alasan == "Ulang manual, alat error"


async def test_ubah_milik_analis_lain_butuh_alasan(masuk):
    o, a = await _order(masuk)
    await isi(a, o["id"], {"HGB": "12.4"})
    b = await masuk("ANALIS", username="analis_dua")
    assert (await isi(b, o["id"], {"HGB": "13.0"})).json()["kode"] == "ALASAN_WAJIB"
    assert (await isi(b, o["id"], {"HGB": "13.0"}, alasan="Salah ketik")).status_code == 200


async def _lipid(masuk):
    adm = await masuk("ADMIN")
    ids = {}
    for kode, tipe, rumus in [("CHOL", "NUMERIK", None), ("HDL", "NUMERIK", None), ("TG", "NUMERIK", None),
                              ("LDL", "HITUNG", "CHOL - HDL - TG/5")]:
        r = await adm.post("/master/pemeriksaan", json={
            "kode": kode, "nama": kode, "kategori_id": 2, "spesimen_tipe_id": 2, "tipe_hasil": tipe, "rumus": rumus,
            "satuan": "mg/dL", "desimal": 0, "is_orderable": False, "urutan_cetak": 20 + len(ids)})
        assert r.status_code == 201, r.text
        ids[kode] = r.json()["id"]
    p = (await adm.post("/master/pemeriksaan", json={"kode": "LIPID", "nama": "Profil Lipid", "kategori_id": 2,
                                                      "spesimen_tipe_id": 2, "is_panel": True, "tipe_hasil": "TEKS",
                                                      "tarif": "150000"})).json()
    await adm.put(f"/master/pemeriksaan/{p['id']}/panel",
                  json=[{"test_id": i, "urutan": n} for n, i in enumerate(ids.values())])


async def test_hitung_ldl_otomatis(masuk):
    await _lipid(masuk)
    o, a = await _order(masuk, kode=("LIPID",))
    await isi(a, o["id"], {"CHOL": "200", "HDL": "50"})
    assert (await hasil_order(a, o["id"]))["LDL"]["status"] == "KOSONG"
    await isi(a, o["id"], {"TG": "150"})
    ldl = (await hasil_order(a, o["id"]))["LDL"]
    assert (ldl["nilai"], ldl["sumber"], ldl["status"]) == ("120", "HITUNG", "DRAFT")
    await isi(a, o["id"], {"TG": "100"})
    assert (await hasil_order(a, o["id"]))["LDL"]["nilai"] == "130"
    r = await isi(a, o["id"], {"LDL": "99"})
    assert r.status_code == 422
    await isi(a, o["id"], {"TG": ""})
    assert (await hasil_order(a, o["id"]))["LDL"]["status"] == "KOSONG"


async def test_pilihan(masuk):
    adm = await masuk("ADMIN")
    r = await adm.post("/master/pemeriksaan", json={"kode": "HBSAG", "nama": "HBsAg", "kategori_id": 3,
                                                    "spesimen_tipe_id": 2, "tipe_hasil": "PILIHAN",
                                                    "pilihan_hasil": "Negatif|Positif", "tarif": "50000"})
    assert r.status_code == 201
    o, a = await _order(masuk, kode=("HBSAG",))
    assert (await isi(a, o["id"], {"HBSAG": "Mungkin"})).status_code == 422
    assert (await isi(a, o["id"], {"HBSAG": "negatif"})).status_code == 200
    h = (await hasil_order(a, o["id"]))["HBSAG"]
    assert h["nilai"] == "Negatif" and h["pilihan"] == ["Negatif", "Positif"]


async def test_sebelumnya_dari_order_lama(masuk, db):
    o1, a = await _order(masuk)
    await isi(a, o1["id"], {"HGB": "11.0"})
    await db.execute(text("UPDATE hasil SET status='VALIDASI', validated_at=now() WHERE order_id=:o"), {"o": o1["id"]})
    await db.commit()
    s = await masuk("SAMPLING")
    o2 = await buat_order_uji(s)
    h = await hasil_order(a, o2["id"])
    assert h["HGB"]["sebelumnya"]["nilai"] == "11.0" and h["HGB"]["sebelumnya"]["flag"] == "L"
    assert h["WBC"]["sebelumnya"] is None


async def test_hasil_bukan_milik_order_404(masuk):
    o1, a = await _order(masuk)
    s = await masuk("SAMPLING")
    o2 = await buat_order_uji(s)
    lain = (await hasil_order(a, o2["id"]))["HGB"]["id"]
    r = await a.post(f"/hasil/order/{o1['id']}", json={"entri": [{"hasil_id": lain, "nilai": "1"}]})
    assert r.status_code == 404


async def test_daftar_tahap_isi(masuk):
    o, a = await _order(masuk, prioritas="CITO")
    an = await masuk("ANALIS")
    for sp in o["spesimen"]:
        await an.post("/spesimen/terima", json={"barcode": sp["barcode"]})
    d = (await a.get("/hasil/daftar", params={"tahap": "isi"})).json()
    assert [x["no_lab"] for x in d] == [o["no_lab"]] and d[0]["jumlah"]["KOSONG"] == 5
    await isi(a, o["id"], {"HGB": "12.4", "WBC": "5", "HCT": "40", "PLT": "18", "GDS": "100"})
    d = (await a.get("/hasil/daftar", params={"tahap": "verifikasi"})).json()
    assert [x["no_lab"] for x in d] == [o["no_lab"]]
    assert d[0]["ada_kritis"] is True and d[0]["kritis_belum_lapor"] is True
    assert (await a.get("/hasil/daftar", params={"tahap": "validasi"})).json() == []


async def test_sampling_tidak_boleh_input_403(masuk):
    o, a = await _order(masuk)
    s = await masuk("SAMPLING")
    baris = await hasil_order(a, o["id"])
    r = await s.post(f"/hasil/order/{o['id']}", json={"entri": [{"hasil_id": baris["HGB"]["id"], "nilai": "1"}]})
    assert r.status_code == 403
    adm = await masuk("ADMIN")
    r = await adm.post(f"/hasil/order/{o['id']}", json={"entri": [{"hasil_id": baris["HGB"]["id"], "nilai": "1"}]})
    assert r.status_code == 403


async def test_riwayat_hasil_terbaru_dulu(masuk):
    o, a = await _order(masuk)
    await isi(a, o["id"], {"HGB": "12.4"})
    await isi(a, o["id"], {"HGB": "13.1"})
    hid = (await hasil_order(a, o["id"]))["HGB"]["id"]
    r = await a.get(f"/hasil/{hid}/riwayat")
    assert r.status_code == 200, r.text
    assert len(r.json()) == 1
    x = r.json()[0]
    assert (x["nilai_lama"], x["nilai_baru"], x["status_lama"], x["status_baru"]) == ("12.4", "13.1", "DRAFT", "DRAFT")
    assert x["user_nama"] == "Pengguna ANALIS" and x["waktu"]
    kasir = await masuk("KASIR")
    assert (await kasir.get(f"/hasil/{hid}/riwayat")).status_code == 403
    assert (await a.get("/hasil/999999/riwayat")).status_code == 404
