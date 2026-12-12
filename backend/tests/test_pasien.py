from datetime import date, timedelta

import pytest

from lis.core.waktu import hari_ini
from lis.services.pasien import umur_teks

SITI = {"no_rm": "045821", "nik": "3279000000000001", "nama": "Siti Aminah", "jk": "P", "tgl_lahir": "1972-03-15"}


async def test_daftar_dengan_rm(masuk):
    c = await masuk("SAMPLING")
    r = await c.post("/pasien", json=SITI)
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["no_rm"] == "045821" and p["nama"] == "Siti Aminah" and p["umur"].startswith("54 th")


async def test_daftar_pasien_luar_dapat_L(masuk):
    c = await masuk("SAMPLING")
    r = await c.post("/pasien", json={"luar": True, "nama": "Tamu MCU", "jk": "L", "tgl_lahir": "1990-01-01"})
    assert r.status_code == 201, r.text
    assert r.json()["no_rm"] == f"L{hari_ini():%y%m%d}0001"
    r = await c.post("/pasien", json={"luar": True, "nama": "Tamu 2", "jk": "P", "tgl_lahir": "1991-01-01"})
    assert r.json()["no_rm"] == f"L{hari_ini():%y%m%d}0002"


async def test_tanpa_rm_dan_bukan_luar_422(masuk):
    c = await masuk("SAMPLING")
    r = await c.post("/pasien", json={"nama": "X", "jk": "L", "tgl_lahir": "1990-01-01"})
    assert r.status_code == 422


async def test_rm_duplikat_409(masuk):
    c = await masuk("SAMPLING")
    await c.post("/pasien", json=SITI)
    r = await c.post("/pasien", json={**SITI, "nik": None, "nama": "Orang Lain"})
    assert r.status_code == 409 and r.json()["kode"] == "NO_RM_DIPAKAI"


@pytest.mark.parametrize("nik", ["123", "32790000000000AB", "32790000000000011"])
async def test_nik_tidak_16_digit_422(masuk, nik):
    c = await masuk("SAMPLING")
    assert (await c.post("/pasien", json={**SITI, "nik": nik})).status_code == 422


async def test_tgl_lahir_masa_depan_422(masuk):
    c = await masuk("SAMPLING")
    besok = (hari_ini() + timedelta(days=1)).isoformat()
    assert (await c.post("/pasien", json={**SITI, "tgl_lahir": besok})).status_code == 422


async def test_cari(masuk):
    c = await masuk("SAMPLING")
    await c.post("/pasien", json=SITI)
    await c.post("/pasien", json={"no_rm": "051233", "nama": "Budi Santoso", "jk": "L", "tgl_lahir": "1988-07-02"})
    assert [p["no_rm"] for p in (await c.get("/pasien", params={"q": "amin"})).json()] == ["045821"]
    assert [p["nama"] for p in (await c.get("/pasien", params={"q": "051233"})).json()] == ["Budi Santoso"]
    assert len((await c.get("/pasien", params={"q": "3279000000000001"})).json()) == 1
    assert (await c.get("/pasien", params={"q": "zzz"})).json() == []


async def test_ubah_pasien(masuk):
    c = await masuk("SAMPLING")
    pid = (await c.post("/pasien", json=SITI)).json()["id"]
    r = await c.put(f"/pasien/{pid}", json={"no_hp": "081234"})
    assert r.status_code == 200 and r.json()["no_hp"] == "081234"
    assert (await c.get(f"/pasien/{pid}")).json()["no_hp"] == "081234"


async def test_dokter_pk_tidak_boleh_daftar_403(masuk):
    c = await masuk("DOKTER_PK")
    assert (await c.post("/pasien", json=SITI)).status_code == 403
    assert (await c.get("/pasien", params={"q": "x"})).status_code == 200


def test_umur_teks():
    assert umur_teks(date(1972, 3, 15), date(2026, 12, 12)) == "54 th 8 bl"
    assert umur_teks(date(2026, 9, 1), date(2026, 12, 12)) == "3 bl 11 hr"
    assert umur_teks(date(2026, 12, 2), date(2026, 12, 12)) == "10 hr"
    assert umur_teks(date(2026, 12, 12), date(2026, 12, 12)) == "0 hr"
