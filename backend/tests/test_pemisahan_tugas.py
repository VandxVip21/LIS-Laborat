"""Temuan audit T1 (pemisahan tugas) dan T6 (verifikasi/validasi tercatat di audit log)."""
from sqlalchemy import text

from tests.conftest import buat_order_uji, hasil_order, isi

NORMAL = {"HGB": "12.4", "WBC": "5", "HCT": "40", "PLT": "250", "GDS": "100"}


async def _terisi(masuk):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    assert (await isi(a, o["id"], NORMAL)).status_code == 200
    h = await hasil_order(a, o["id"])
    return o, a, [x["id"] for x in h.values()]


async def _aksi(db, aksi: str) -> list:
    return (await db.execute(text("SELECT detail FROM audit_log WHERE aksi=:a ORDER BY id"), {"a": aksi})).scalars().all()


async def test_penginput_tidak_boleh_memverifikasi_hasilnya_sendiri(masuk, db):
    o, a, ids = await _terisi(masuk)
    r = await a.post("/hasil/verifikasi", json={"hasil_ids": ids})
    assert r.status_code == 409 and r.json()["kode"] == "PEMISAHAN_TUGAS"
    assert "orang lain" in r.json()["detail"]
    assert (await db.execute(text("SELECT count(*) FROM hasil WHERE status='VERIFIKASI'"))).scalar() == 0


async def test_verifikator_tidak_boleh_memvalidasi_verifikasinya_sendiri(masuk):
    o, a, ids = await _terisi(masuk)
    d = await masuk("DOKTER_PK")
    assert (await d.post("/hasil/verifikasi", json={"hasil_ids": ids})).status_code == 200
    r = await d.post("/hasil/validasi", json={"hasil_ids": ids})
    assert r.status_code == 409 and r.json()["kode"] == "PEMISAHAN_TUGAS"
    d2 = await masuk("DOKTER_PK", "u_dokter2")
    assert (await d2.post("/hasil/validasi", json={"hasil_ids": ids})).status_code == 200


async def test_pengecualian_pemisahan_tugas_diizinkan_dan_tercatat(masuk, db):
    adm = await masuk("ADMIN")
    assert (await adm.put("/pengaturan", json={"izinkan_tanpa_pemisahan_tugas": "1"})).status_code == 200
    o, a, ids = await _terisi(masuk)
    assert (await a.post("/hasil/verifikasi", json={"hasil_ids": ids})).status_code == 200
    detail = await _aksi(db, "TANPA_PEMISAHAN_TUGAS")
    assert detail == [{"no_lab": o["no_lab"], "tahap": "VERIFIKASI", "jumlah": len(ids)}]


async def test_nilai_pengaturan_pemisahan_tugas_hanya_0_atau_1(masuk):
    adm = await masuk("ADMIN")
    r = await adm.put("/pengaturan", json={"izinkan_tanpa_pemisahan_tugas": "ya"})
    assert r.status_code == 422


async def test_verifikasi_validasi_kembalikan_lapor_tercatat_di_audit(masuk, db):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    await isi(a, o["id"], {**NORMAL, "PLT": "18"})
    h = await hasil_order(a, o["id"])
    ids = [x["id"] for x in h.values()]
    v = await masuk("ANALIS", "u_analis2")
    lapor = {"dilaporkan_ke": "dr. Andi", "via": "TELEPON", "read_back": True}
    assert (await v.post(f"/hasil/{h['PLT']['id']}/lapor-kritis", json=lapor)).status_code == 200
    assert (await v.post("/hasil/verifikasi", json={"hasil_ids": ids})).status_code == 200
    d = await masuk("DOKTER_PK")
    assert (await d.post(f"/hasil/{h['HGB']['id']}/kembalikan", json={"alasan": "Ulang"})).status_code == 200
    assert (await d.post("/hasil/validasi", json={"hasil_ids": [i for i in ids if i != h["HGB"]["id"]]})).status_code == 200
    assert await _aksi(db, "LAPOR_KRITIS") == [{"no_lab": o["no_lab"], "kode": "PLT"}]
    assert await _aksi(db, "VERIFIKASI_HASIL") == [{"no_lab": o["no_lab"], "jumlah": 5}]
    assert await _aksi(db, "KEMBALIKAN_HASIL") == [{"no_lab": o["no_lab"], "kode": "HGB"}]
    assert await _aksi(db, "VALIDASI_HASIL") == [{"no_lab": o["no_lab"], "jumlah": 4}]
