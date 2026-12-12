"""Temuan audit T2: QC harian (Westgard) dan penahan validasi bila QC belum lulus."""
import pytest
from sqlalchemy import text

from lis.services.westgard import evaluasi
from tests.test_hasil_alur import _terverifikasi


@pytest.mark.parametrize("z, lama, harapan", [
    (0.5, [], ("DITERIMA", None)),
    (2.3, [0.1], ("PERINGATAN", "1-2s")),
    (3.2, [], ("DITOLAK", "1-3s")),
    (-3.1, [0.0], ("DITOLAK", "1-3s")),
    (2.2, [2.1], ("DITOLAK", "2-2s")),
    (2.2, [-2.1], ("DITOLAK", "R-4s")),
    (1.2, [1.1, 1.5, 1.3], ("DITOLAK", "4-1s")),
    (0.3, [0.2] * 9, ("DITOLAK", "10x")),
    (-0.3, [0.2] * 9, ("DITERIMA", None)),
    (1.2, [1.1, -1.5, 1.3], ("DITERIMA", None)),
])
def test_aturan_westgard(z, lama, harapan):
    assert evaluasi(z, lama) == harapan


async def _material(masuk, db, kode="HGB", mean="10", sd="0.5", **kw):
    await db.execute(text("INSERT INTO alat(id, nama, protokol, koneksi) VALUES (1, 'Sysmex XN-350', 'ASTM', 'TCP_SERVER') "
                          "ON CONFLICT DO NOTHING"))
    await db.commit()
    adm = await masuk("ADMIN")
    tid = {t["kode"]: t["id"] for t in (await adm.get("/master/pemeriksaan")).json()}[kode]
    r = await adm.post("/qc/material", json={"alat_id": 1, "test_id": tid, "nama_kontrol": "XN Check", "no_lot": "L2611",
                                             "level": "L1", "target_mean": mean, "target_sd": sd, **kw})
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def test_input_qc_menghitung_z_dan_status(masuk, db):
    mid = await _material(masuk, db)
    a = await masuk("ANALIS")
    r = await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "10.2"})
    assert r.status_code == 201, r.text
    assert (float(r.json()["z_score"]), r.json()["status"], r.json()["aturan_westgard"]) == (0.4, "DITERIMA", None)
    r = await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "11.7"})
    assert (r.json()["status"], r.json()["aturan_westgard"]) == ("DITOLAK", "1-3s")
    riwayat = (await a.get(f"/qc/hasil?material_id={mid}")).json()
    assert [x["status"] for x in riwayat] == ["DITOLAK", "DITERIMA"]
    m = {x["id"]: x for x in (await a.get("/qc/material")).json()}[mid]
    assert (m["test_kode"], m["alat_nama"], m["status_hari_ini"]) == ("HGB", "Sysmex XN-350", "DITOLAK")
    assert (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='INPUT_QC'"))).scalar() == 2


async def test_validasi_tertahan_sampai_qc_hari_ini_diterima(masuk, db):
    mid = await _material(masuk, db)
    o, a, h, d = await _terverifikasi(masuk)
    ids = [x["id"] for x in h.values()]
    r = await d.post("/hasil/validasi", json={"hasil_ids": ids})
    assert r.status_code == 409 and r.json()["kode"] == "QC_BELUM_LULUS" and r.json()["kode_tes"] == ["HGB"]
    assert "belum diinput" in r.json()["detail"]
    await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "11.7"})
    r = await d.post("/hasil/validasi", json={"hasil_ids": ids})
    assert r.status_code == 409 and "ditolak" in r.json()["detail"]
    await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "10.1", "tindakan": "Kalibrasi ulang, kontrol diulang"})
    assert (await d.post("/hasil/validasi", json={"hasil_ids": ids})).status_code == 200


async def test_ulang_setelah_ditolak_wajib_menyebut_tindakan(masuk, db):
    mid = await _material(masuk, db)
    a = await masuk("ANALIS")
    assert (await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "11.7"})).json()["status"] == "DITOLAK"
    r = await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "10.1", "tindakan": "  "})
    assert r.status_code == 409 and r.json()["kode"] == "TINDAKAN_WAJIB"
    r = await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "10.1", "tindakan": "Ganti reagen, kontrol diulang"})
    assert r.status_code == 201 and r.json()["tindakan"] == "Ganti reagen, kontrol diulang"


async def test_qc_kemarin_tidak_berlaku_untuk_hari_ini(masuk, db):
    mid = await _material(masuk, db)
    o, a, h, d = await _terverifikasi(masuk)
    await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "10.0"})
    await db.execute(text("UPDATE qc_hasil SET waktu = now() - interval '1 day'"))
    await db.commit()
    r = await d.post("/hasil/validasi", json={"hasil_ids": [x["id"] for x in h.values()]})
    assert r.status_code == 409 and r.json()["kode"] == "QC_BELUM_LULUS"


async def test_pengaturan_wajib_qc_bisa_dimatikan(masuk, db):
    await _material(masuk, db)
    o, a, h, d = await _terverifikasi(masuk)
    adm = await masuk("ADMIN")
    assert (await adm.put("/pengaturan", json={"wajib_qc": "0"})).status_code == 200
    assert (await d.post("/hasil/validasi", json={"hasil_ids": [x["id"] for x in h.values()]})).status_code == 200


async def test_material_kedaluwarsa_tidak_bisa_dipakai(masuk, db):
    mid = await _material(masuk, db, tgl_expired="2020-01-01")
    a = await masuk("ANALIS")
    r = await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "10"})
    assert r.status_code == 409 and r.json()["kode"] == "QC_KEDALUWARSA"


async def test_hanya_admin_mengatur_material(masuk):
    a = await masuk("ANALIS")
    r = await a.post("/qc/material", json={"alat_id": 1, "test_id": 1, "nama_kontrol": "x", "no_lot": "x", "level": "L1",
                                           "target_mean": "1", "target_sd": "1"})
    assert r.status_code == 403
