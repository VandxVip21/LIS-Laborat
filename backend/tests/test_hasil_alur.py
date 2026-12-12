from sqlalchemy import text

from tests.conftest import buat_order_uji, hasil_order, isi

LENGKAP = {"HGB": "12.4", "WBC": "3,10", "HCT": "44.8", "PLT": "18", "GDS": "118"}
LAPOR = {"dilaporkan_ke": "dr. Andi (DPJP)", "via": "TELEPON", "read_back": True}


async def _terisi(masuk, nilai=LENGKAP):
    s = await masuk("SAMPLING")
    o = await buat_order_uji(s)
    a = await masuk("ANALIS")
    assert (await isi(a, o["id"], nilai)).status_code == 200
    # Verifikasi oleh analis lain (pemisahan tugas, temuan audit T1).
    v = await masuk("ANALIS", "u_analis2")
    return o, v, await hasil_order(a, o["id"])


async def _status_order(db, oid):
    return (await db.execute(text("SELECT status FROM lab_order WHERE id=:o"), {"o": oid})).scalar()


async def test_verifikasi_ditolak_bila_kritis_belum_dilapor(masuk, db):
    o, a, h = await _terisi(masuk)
    r = await a.post("/hasil/verifikasi", json={"hasil_ids": [x["id"] for x in h.values()]})
    assert r.status_code == 409 and r.json()["kode"] == "KRITIS_BELUM_DILAPOR" and r.json()["kode_tes"] == ["PLT"]
    assert all(x["status"] == "DRAFT" for x in (await hasil_order(a, o["id"])).values())


async def test_lapor_kritis_lalu_verifikasi(masuk, db):
    o, a, h = await _terisi(masuk)
    r = await a.post(f"/hasil/{h['PLT']['id']}/lapor-kritis", json=LAPOR)
    assert r.status_code == 200, r.text
    assert {x["kode"]: x for x in r.json()}["PLT"]["kritis_dilaporkan"] is True
    r = await a.post("/hasil/verifikasi", json={"hasil_ids": [x["id"] for x in h.values()]})
    assert r.status_code == 200
    assert all(x["status"] == "VERIFIKASI" and x["verified_by_nama"] == "Pengguna ANALIS" for x in r.json())
    assert await _status_order(db, o["id"]) == "VERIFIKASI"
    lapor = (await db.execute(text("SELECT dilaporkan_ke, via, read_back FROM nilai_kritis_lapor"))).one()
    assert tuple(lapor) == ("dr. Andi (DPJP)", "TELEPON", True)


async def test_lapor_kritis_hasil_normal_409(masuk):
    o, a, h = await _terisi(masuk)
    r = await a.post(f"/hasil/{h['HGB']['id']}/lapor-kritis", json=LAPOR)
    assert r.status_code == 409 and r.json()["kode"] == "BUKAN_KRITIS"


async def test_verifikasi_sebagian_order_tetap_proses(masuk, db):
    o, a, h = await _terisi(masuk)
    assert (await a.post("/hasil/verifikasi", json={"hasil_ids": [h["HGB"]["id"]]})).status_code == 200
    assert await _status_order(db, o["id"]) == "PROSES"


async def test_verifikasi_campur_status_tidak_mengubah_apa_pun(masuk):
    o, a, h = await _terisi(masuk, {"HGB": "12.4"})
    r = await a.post("/hasil/verifikasi", json={"hasil_ids": [h["HGB"]["id"], h["WBC"]["id"]]})
    assert r.status_code == 409 and r.json()["kode"] == "STATUS_TIDAK_SESUAI"
    assert (await hasil_order(a, o["id"]))["HGB"]["status"] == "DRAFT"


async def test_hasil_dari_dua_order_422(masuk):
    o, a, h = await _terisi(masuk, {"HGB": "12.4"})
    o2, _, h2 = await _terisi(masuk, {"HGB": "12.5"})
    r = await a.post("/hasil/verifikasi", json={"hasil_ids": [h["HGB"]["id"], h2["HGB"]["id"]]})
    assert r.status_code == 422


async def _terverifikasi(masuk):
    o, a, h = await _terisi(masuk)
    await a.post(f"/hasil/{h['PLT']['id']}/lapor-kritis", json=LAPOR)
    await a.post("/hasil/verifikasi", json={"hasil_ids": [x["id"] for x in h.values()]})
    return o, a, h, await masuk("DOKTER_PK")


async def test_analis_tidak_boleh_validasi_403(masuk):
    o, a, h, d = await _terverifikasi(masuk)
    assert (await a.post("/hasil/validasi", json={"hasil_ids": [h["HGB"]["id"]]})).status_code == 403


async def test_validasi_semua_order_selesai(masuk, db):
    o, a, h, d = await _terverifikasi(masuk)
    r = await d.post("/hasil/validasi", json={"hasil_ids": [h["HGB"]["id"]]})
    assert r.status_code == 200 and await _status_order(db, o["id"]) == "VERIFIKASI"
    r = await d.post("/hasil/validasi", json={"hasil_ids": [x["id"] for x in h.values() if x["kode"] != "HGB"]})
    assert r.status_code == 200
    assert all(x["status"] == "VALIDASI" and x["validated_by_nama"] == "Pengguna DOKTER_PK" for x in r.json())
    row = (await db.execute(text("SELECT status, tgl_selesai FROM lab_order WHERE id=:o"), {"o": o["id"]})).one()
    assert row[0] == "SELESAI" and row[1] is not None


async def test_validasi_hasil_draft_409(masuk):
    o, a, h = await _terisi(masuk)
    d = await masuk("DOKTER_PK")
    r = await d.post("/hasil/validasi", json={"hasil_ids": [h["HGB"]["id"]]})
    assert r.status_code == 409


async def test_kembalikan_ke_draft(masuk, db):
    o, a, h, d = await _terverifikasi(masuk)
    assert (await d.post(f"/hasil/{h['HGB']['id']}/kembalikan", json={"alasan": ""})).status_code == 422
    r = await d.post(f"/hasil/{h['HGB']['id']}/kembalikan", json={"alasan": "Cek ulang, tidak sesuai klinis"})
    assert r.status_code == 200
    hg = {x["kode"]: x for x in r.json()}["HGB"]
    assert hg["status"] == "DRAFT" and hg["verified_by_nama"] is None
    assert await _status_order(db, o["id"]) == "PROSES"
    alasan = (await db.execute(text("SELECT alasan FROM hasil_riwayat WHERE status_baru='DRAFT' "
                                    "AND status_lama='VERIFIKASI'"))).scalar()
    assert alasan == "Cek ulang, tidak sesuai klinis"


async def _selesai(masuk):
    o, a, h, d = await _terverifikasi(masuk)
    await d.post("/hasil/validasi", json={"hasil_ids": [x["id"] for x in h.values()]})
    return o, a, h, d


async def test_koreksi_setelah_validasi(masuk, db):
    o, a, h, d = await _selesai(masuk)
    assert (await d.post(f"/hasil/{h['HGB']['id']}/koreksi", json={"nilai": "11.4", "alasan": ""})).status_code == 422
    r = await d.post(f"/hasil/{h['HGB']['id']}/koreksi", json={"nilai": "11.4", "alasan": "Salah ketik"})
    assert r.status_code == 200, r.text
    hg = {x["kode"]: x for x in r.json()}["HGB"]
    assert (hg["nilai"], hg["flag"], hg["status"], hg["revisi"]) == ("11.4", "L", "VALIDASI", 1)
    assert await _status_order(db, o["id"]) == "SELESAI"
    rw = (await db.execute(text("SELECT nilai_lama, nilai_baru, alasan FROM hasil_riwayat ORDER BY id DESC LIMIT 1"))).one()
    assert tuple(rw) == ("12.4", "11.4", "Salah ketik")
    aksi = (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='KOREKSI_HASIL'"))).scalar()
    assert aksi == 1


async def test_koreksi_jadi_kritis_butuh_laporan(masuk):
    o, a, h, d = await _selesai(masuk)
    r = await d.post(f"/hasil/{h['HGB']['id']}/koreksi", json={"nilai": "6.5", "alasan": "Salah ketik"})
    assert r.status_code == 409 and r.json()["kode"] == "KRITIS_BELUM_DILAPOR"
    assert (await hasil_order(d, o["id"]))["HGB"]["nilai"] == "12.4"
    r = await d.post(f"/hasil/{h['HGB']['id']}/koreksi",
                     json={"nilai": "6.5", "alasan": "Salah ketik", "lapor": LAPOR})
    assert r.status_code == 200
    hg = {x["kode"]: x for x in r.json()}["HGB"]
    assert hg["flag"] == "LL" and hg["kritis_dilaporkan"] is True


async def test_koreksi_hasil_belum_validasi_409(masuk):
    o, a, h = await _terisi(masuk)
    d = await masuk("DOKTER_PK")
    r = await d.post(f"/hasil/{h['HGB']['id']}/koreksi", json={"nilai": "11", "alasan": "x"})
    assert r.status_code == 409


async def test_koreksi_oleh_analis_403(masuk):
    o, a, h, d = await _selesai(masuk)
    r = await a.post(f"/hasil/{h['HGB']['id']}/koreksi", json={"nilai": "11.4", "alasan": "x"})
    assert r.status_code == 403


async def test_admin_tidak_boleh_verifikasi_403(masuk):
    o, a, h = await _terisi(masuk)
    adm = await masuk("ADMIN")
    assert (await adm.post("/hasil/verifikasi", json={"hasil_ids": [h["HGB"]["id"]]})).status_code == 403


async def test_koreksi_komponen_memperbarui_hitung(masuk):
    from tests.test_hasil_input import _lipid

    await _lipid(masuk)
    s = await masuk("SAMPLING")
    o = await buat_order_uji(s, kode=("LIPID",))
    a = await masuk("ANALIS")
    await isi(a, o["id"], {"CHOL": "200", "HDL": "50", "TG": "150"})
    h = await hasil_order(a, o["id"])
    ids = [x["id"] for x in h.values()]
    assert (await (await masuk("ANALIS", "u_analis2")).post("/hasil/verifikasi", json={"hasil_ids": ids})).status_code == 200
    d = await masuk("DOKTER_PK")
    assert (await d.post("/hasil/validasi", json={"hasil_ids": ids})).status_code == 200
    assert (await d.post(f"/hasil/{h['LDL']['id']}/koreksi", json={"nilai": "1", "alasan": "x"})).status_code == 422
    r = await d.post(f"/hasil/{h['TG']['id']}/koreksi", json={"nilai": "100", "alasan": "Salah ketik"})
    assert r.status_code == 200
    ldl = {x["kode"]: x for x in r.json()}["LDL"]
    assert (ldl["nilai"], ldl["revisi"], ldl["status"]) == ("130", 1, "VALIDASI")
