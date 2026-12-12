from sqlalchemy import select

from lis.models import AuditLog
from tests.conftest import PASSWORD_UJI


async def _test_id(c, kode):
    return next(t["id"] for t in (await c.get("/master/pemeriksaan", params={"q": kode})).json() if t["kode"] == kode)


async def test_admin_buat_dokter_dan_audit(masuk, db):
    c = await masuk("ADMIN")
    r = await c.post("/master/dokter", json={"kode": "D9", "nama": "dr. Rina, Sp.PD", "spesialis": "Penyakit Dalam"})
    assert r.status_code == 201, r.text
    d = r.json()
    assert d["kode"] == "D9" and d["aktif"] is True
    r = await c.put(f"/master/dokter/{d['id']}", json={"nama": "dr. Rina Wati, Sp.PD"})
    assert r.status_code == 200 and r.json()["nama"] == "dr. Rina Wati, Sp.PD"
    log = (await db.execute(select(AuditLog).where(AuditLog.aksi == "UBAH_MASTER"))).scalars().all()
    assert [a.detail for a in log] == [{"entitas": "dokter", "id": d["id"]}] * 2


async def test_kode_ganda_409(masuk):
    c = await masuk("ADMIN")
    await c.post("/master/unit", json={"kode": "IGD", "nama": "IGD", "tipe": "IGD"})
    r = await c.post("/master/unit", json={"kode": "IGD", "nama": "IGD lagi", "tipe": "IGD"})
    assert r.status_code == 409 and r.json()["kode"] == "DATA_GANDA"


async def test_analis_tidak_boleh_ubah_master_403(masuk):
    c = await masuk("ANALIS")
    assert (await c.post("/master/dokter", json={"kode": "D9", "nama": "x"})).status_code == 403
    assert (await c.get("/master/dokter")).status_code == 200


async def test_cari_pemeriksaan(masuk):
    c = await masuk("SAMPLING")
    r = (await c.get("/master/pemeriksaan", params={"q": "hemo"})).json()
    assert [t["kode"] for t in r] == ["HGB"]
    dl = next(t for t in (await c.get("/master/pemeriksaan", params={"q": "DL"})).json() if t["kode"] == "DL")
    assert [a["kode"] for a in dl["anggota"]] == ["HGB", "WBC", "HCT", "PLT"]
    assert dl["kategori_nama"] == "Hematologi" and dl["spesimen_kode"] == "EDTA"


async def test_rumus_kode_tak_dikenal_409(masuk):
    c = await masuk("ADMIN")
    r = await c.post("/master/pemeriksaan", json={
        "kode": "LDL", "nama": "LDL", "kategori_id": 2, "tipe_hasil": "HITUNG", "rumus": "CHOL - HDL - TG/5"})
    assert r.status_code == 409 and r.json()["kode"] == "RUMUS_TIDAK_VALID"
    assert "CHOL" in r.json()["detail"]
    r = await c.post("/master/pemeriksaan", json={
        "kode": "X", "nama": "X", "kategori_id": 2, "tipe_hasil": "HITUNG", "rumus": "__import__('os')"})
    assert r.status_code == 409


async def test_pilihan_wajib_isi(masuk):
    c = await masuk("ADMIN")
    r = await c.post("/master/pemeriksaan", json={"kode": "HBSAG", "nama": "HBsAg", "kategori_id": 3,
                                                  "tipe_hasil": "PILIHAN"})
    assert r.status_code == 409 and r.json()["kode"] == "PILIHAN_KOSONG"


async def test_rumus_valid_diterima(masuk):
    c = await masuk("ADMIN")
    r = await c.post("/master/pemeriksaan", json={"kode": "HGB2", "nama": "HGB x2", "kategori_id": 1,
                                                  "tipe_hasil": "HITUNG", "rumus": "HGB * 2", "desimal": 1})
    assert r.status_code == 201, r.text


async def test_ganti_anggota_panel(masuk):
    c = await masuk("ADMIN")
    dl, hgb, plt, gds = [await _test_id(c, k) for k in ("DL", "HGB", "PLT", "GDS")]
    r = await c.put(f"/master/pemeriksaan/{dl}/panel", json=[{"test_id": plt, "urutan": 1}, {"test_id": hgb, "urutan": 2}])
    assert r.status_code == 200
    assert [a["kode"] for a in r.json()] == ["PLT", "HGB"]
    r = await c.put(f"/master/pemeriksaan/{dl}/panel", json=[{"test_id": dl, "urutan": 1}])
    assert r.status_code == 409 and r.json()["kode"] == "PANEL_TIDAK_VALID"
    r = await c.put(f"/master/pemeriksaan/{gds}/panel", json=[{"test_id": hgb, "urutan": 1}])
    assert r.status_code == 409


async def test_ganti_rujukan(masuk):
    c = await masuk("ADMIN")
    hgb = await _test_id(c, "HGB")
    baris = [{"jk": "S", "umur_min_hari": 0, "umur_max_hari": 54750, "nilai_min": "11", "nilai_max": "16",
              "kritis_min": "6", "kritis_max": "21", "teks_rujukan": "11 - 16"}]
    r = await c.put(f"/master/pemeriksaan/{hgb}/rujukan", json=baris)
    assert r.status_code == 200
    got = (await c.get(f"/master/pemeriksaan/{hgb}/rujukan")).json()
    assert len(got) == 1 and got[0]["teks_rujukan"] == "11 - 16" and float(got[0]["kritis_max"]) == 21


async def test_mapping_alat(masuk):
    c = await masuk("ADMIN")
    alat = (await c.post("/master/alat", json={"nama": "Sysmex", "protokol": "ASTM", "koneksi": "TCP_SERVER",
                                               "port": "5100"})).json()
    hgb = await _test_id(c, "HGB")
    r = await c.put(f"/master/alat/{alat['id']}/mapping", json=[{"kode_alat": "HGB", "test_id": hgb, "faktor": "1"}])
    assert r.status_code == 200
    got = (await c.get(f"/master/alat/{alat['id']}/mapping")).json()
    assert got == [{"kode_alat": "HGB", "test_id": hgb, "test_kode": "HGB", "faktor": "1.0000"}]


async def test_protokol_tidak_valid_422(masuk):
    c = await masuk("ADMIN")
    r = await c.post("/master/alat", json={"nama": "x", "protokol": "NGAWUR", "koneksi": "TCP_SERVER"})
    assert r.status_code == 422


async def test_buat_user_dan_nonaktifkan(masuk, client):
    c = await masuk("ADMIN")
    r = await c.post("/users", json={"username": "rina", "nama": "Rina", "peran": "ANALIS", "password": "awalan12345"})
    assert r.status_code == 201, r.text
    uid = r.json()["id"]
    assert r.json()["wajib_ganti_password"] is True
    assert (await client.post("/auth/masuk", json={"username": "rina", "password": "awalan12345"})).status_code == 200
    assert (await c.put(f"/users/{uid}", json={"aktif": False})).status_code == 200
    assert (await client.get("/auth/saya")).status_code == 401
    assert (await client.post("/auth/masuk", json={"username": "rina", "password": "awalan12345"})).status_code == 401
    daftar = (await c.get("/users")).json()
    assert "password_hash" not in daftar[0]


async def test_user_hanya_admin(masuk):
    c = await masuk("DOKTER_PK")
    assert (await c.get("/users")).status_code == 403
