"""Nomor WhatsApp akun Dokter PK (users.no_wa): format tersimpan 62xxxxxxxxxx, hanya ADMIN yang mengubah.

Kolom ini dibaca service WhatsApp (dikerjakan terpisah); kosong berarti akun itu tidak bisa dikirimi WhatsApp.
"""
import json
import os
import subprocess
import sys

import pytest
from sqlalchemy import text

from lis.core.db import engine
from lis.core.errors import TidakValid
from lis.core.telepon import normalkan_no_wa, samarkan_no_wa
from tests.conftest import BACKEND, PASSWORD_UJI, TEST_DB, buat_user

DOKTER = {"username": "dr_rina", "nama": "dr. Rina Contoh, Sp.PK", "peran": "DOKTER_PK", "password": "Lab-sehat-2026"}


# ---------------------------------------------------------------- normalisasi
@pytest.mark.parametrize("masukan, tersimpan", [
    ("081234567890", "6281234567890"),
    ("+6281234567890", "6281234567890"),
    ("6281234567890", "6281234567890"),
    ("0812-3456-7890", "6281234567890"),
    ("+62 812-3456-7890", "6281234567890"),
    ("  0812 3456 789  ", "628123456789"),
    ("081234567", "6281234567"),  # 10 digit: batas bawah
    ("628123456789012", "628123456789012"),  # 15 digit: batas atas
])
def test_normalisasi_ke_format_62(masukan, tersimpan):
    assert normalkan_no_wa(masukan) == tersimpan


@pytest.mark.parametrize("kosong", [None, "", "   "])
def test_kosong_boleh_dan_disimpan_null(kosong):
    assert normalkan_no_wa(kosong) is None


@pytest.mark.parametrize("masukan, potongan_pesan", [
    ("0812abc7890", "hanya boleh berisi angka"),
    ("0812.3456.7890", "hanya boleh berisi angka"),
    ("62+81234567890", "hanya boleh berisi angka"),
    ("+1 202 555 0100", "diawali 08, +62, atau 62"),
    ("+081234567890", "diawali 08, +62, atau 62"),
    ("12345678901", "diawali 08, +62, atau 62"),
    ("6208123456789", "tidak diawali 0"),
    ("0062812345678", "tidak diawali 0"),
    ("08123456", "10–15 digit"),
    ("6281234567890123", "10–15 digit"),
])
def test_format_salah_ditolak_dengan_pesan_jelas(masukan, potongan_pesan):
    with pytest.raises(TidakValid) as e:
        normalkan_no_wa(masukan)
    assert e.value.kode == "NO_WA_TIDAK_VALID"
    assert potongan_pesan in e.value.pesan


# ---------------------------------------------------------------- penyamaran
def test_penyamaran_menyisakan_empat_digit_depan_dan_tiga_belakang():
    assert samarkan_no_wa("628123456789") == "6281•••••789"
    assert samarkan_no_wa("6281234567") == "6281•••••567"  # panjang nomor tidak terbaca dari samaran
    assert samarkan_no_wa(None) is None


# ---------------------------------------------------------------- API pengguna
async def test_admin_membuat_dokter_pk_dengan_nomor_wa(masuk):
    adm = await masuk("ADMIN")
    r = await adm.post("/users", json={**DOKTER, "no_wa": "0812-3456-789"})
    assert r.status_code == 201, r.text
    assert r.json()["no_wa"] == "628123456789"
    daftar = {u["username"]: u for u in (await adm.get("/users")).json()}
    assert daftar["dr_rina"]["no_wa"] == "628123456789"


async def test_akun_tanpa_nomor_wa_bernilai_null(masuk):
    adm = await masuk("ADMIN")
    r = await adm.post("/users", json=DOKTER)
    assert r.status_code == 201 and r.json()["no_wa"] is None


async def test_format_salah_saat_membuat_akun_dijawab_422_dan_akun_tidak_dibuat(masuk):
    adm = await masuk("ADMIN")
    r = await adm.post("/users", json={**DOKTER, "no_wa": "0812-ABC"})
    assert r.status_code == 422, r.text
    assert r.json()["kode"] == "NO_WA_TIDAK_VALID"
    assert "No. HP WhatsApp" in r.json()["detail"]
    assert "dr_rina" not in {u["username"] for u in (await adm.get("/users")).json()}


async def test_admin_mengubah_mengosongkan_dan_membiarkan_nomor_wa(masuk):
    adm = await masuk("ADMIN")
    uid = (await adm.post("/users", json={**DOKTER, "no_wa": "081234567890"})).json()["id"]
    r = await adm.put(f"/users/{uid}", json={"no_wa": "+62 812 3456 789"})
    assert r.status_code == 200 and r.json()["no_wa"] == "628123456789"
    # field tidak dikirim: nomor tetap
    r = await adm.put(f"/users/{uid}", json={"nama": "dr. Rina Wati, Sp.PK"})
    assert r.json()["no_wa"] == "628123456789"
    # format salah: 422, nomor lama tetap tersimpan
    r = await adm.put(f"/users/{uid}", json={"no_wa": "0812"})
    assert r.status_code == 422 and r.json()["kode"] == "NO_WA_TIDAK_VALID"
    assert {u["id"]: u for u in (await adm.get("/users")).json()}[uid]["no_wa"] == "628123456789"
    # dikosongkan: null
    for kosong in ("", None):
        r = await adm.put(f"/users/{uid}", json={"no_wa": "081234567890"})
        r = await adm.put(f"/users/{uid}", json={"no_wa": kosong})
        assert r.status_code == 200 and r.json()["no_wa"] is None


def _daftar(r) -> dict:
    return {u["username"]: u for u in r.json()}


# ---------------------------------------------------------------- khusus DOKTER_PK
async def test_nomor_wa_untuk_peran_selain_dokter_pk_ditolak_422(masuk):
    """Ditolak, bukan diam-diam diabaikan: admin tidak boleh mengira nomornya tersimpan."""
    adm = await masuk("ADMIN")
    analis = {**DOKTER, "username": "analis_b", "nama": "Budi Analis Contoh", "peran": "ANALIS"}
    r = await adm.post("/users", json={**analis, "no_wa": "081234567890"})
    assert r.status_code == 422, r.text
    assert r.json()["kode"] == "NO_WA_KHUSUS_DOKTER_PK"
    assert "Dokter PK" in r.json()["detail"]
    assert "analis_b" not in _daftar(await adm.get("/users"))
    # kosong boleh untuk peran apa pun
    for kosong in ("", None):
        r = await adm.post("/users", json={**analis, "username": f"analis_{len(str(kosong))}", "no_wa": kosong})
        assert r.status_code == 201 and r.json()["no_wa"] is None
    uid = r.json()["id"]
    r = await adm.put(f"/users/{uid}", json={"no_wa": "081234567890"})
    assert r.status_code == 422 and r.json()["kode"] == "NO_WA_KHUSUS_DOKTER_PK"
    assert r.json()["detail"].startswith("No. HP WhatsApp hanya untuk akun Dokter PK")


async def test_peran_diganti_sambil_mengirim_nomor_ditolak_dan_tidak_ada_yang_berubah(masuk):
    adm = await masuk("ADMIN")
    uid = (await adm.post("/users", json={**DOKTER, "no_wa": "081234567890"})).json()["id"]
    r = await adm.put(f"/users/{uid}", json={"peran": "ANALIS", "no_wa": "081299998888"})
    assert r.status_code == 422 and r.json()["kode"] == "NO_WA_KHUSUS_DOKTER_PK"
    u = _daftar(await adm.get("/users"))["dr_rina"]
    assert (u["peran"], u["no_wa"]) == ("DOKTER_PK", "6281234567890")


async def test_peran_diganti_dari_dokter_pk_mengosongkan_nomor_dan_dicatat_tersamar(masuk, db):
    adm = await masuk("ADMIN")
    uid = (await adm.post("/users", json={**DOKTER, "no_wa": "081234567890"})).json()["id"]
    r = await adm.put(f"/users/{uid}", json={"peran": "KOORDINATOR"})
    assert r.status_code == 200, r.text
    assert (r.json()["peran"], r.json()["no_wa"]) == ("KOORDINATOR", None)
    detail = (await db.execute(text(
        "SELECT detail FROM audit_log WHERE tabel='users' AND ref_id=:i AND aksi='UBAH_MASTER' ORDER BY id DESC"),
        {"i": uid})).scalars().first()
    assert detail["no_wa"] == {"lama": "6281•••••890", "baru": None, "sebab": "PERAN_BUKAN_DOKTER_PK"}
    assert "6281234567890" not in json.dumps(detail)
    # nomornya bebas dipakai akun lain sesudahnya
    r = await adm.post("/users", json={**DOKTER, "username": "dr_bayu", "no_wa": "081234567890"})
    assert r.status_code == 201, r.text


async def test_peran_diganti_ke_dokter_pk_boleh_sekalian_mengisi_nomor(masuk):
    adm = await masuk("ADMIN")
    uid = (await adm.post("/users", json={**DOKTER, "peran": "ANALIS"})).json()["id"]
    r = await adm.put(f"/users/{uid}", json={"peran": "DOKTER_PK", "no_wa": "0812 3456 7890"})
    assert r.status_code == 200, r.text
    assert (r.json()["peran"], r.json()["no_wa"]) == ("DOKTER_PK", "6281234567890")


# ---------------------------------------------------------------- unik antar akun
DIPAKAI = "Nomor ini sudah terdaftar di akun lain."


@pytest.mark.parametrize("bentuk_lain", ["081234567890", "+62 812-3456-7890", "6281234567890"])
async def test_nomor_yang_sama_setelah_normalisasi_ditolak_409_tanpa_menyebut_pemilik(masuk, bentuk_lain):
    adm = await masuk("ADMIN")
    assert (await adm.post("/users", json={**DOKTER, "no_wa": "0812-3456-7890"})).status_code == 201
    bayu = {**DOKTER, "username": "dr_bayu", "nama": "dr. Bayu Contoh, Sp.PK"}
    r = await adm.post("/users", json={**bayu, "no_wa": bentuk_lain})
    assert r.status_code == 409, r.text
    assert r.json() == {"detail": DIPAKAI, "kode": "NO_WA_DIPAKAI"}
    assert "dr_bayu" not in _daftar(await adm.get("/users"))
    # lewat PUT juga
    uid = (await adm.post("/users", json=bayu)).json()["id"]
    r = await adm.put(f"/users/{uid}", json={"no_wa": bentuk_lain})
    assert r.status_code == 409 and r.json() == {"detail": DIPAKAI, "kode": "NO_WA_DIPAKAI"}
    assert "rina" not in r.text.lower()
    assert _daftar(await adm.get("/users"))["dr_bayu"]["no_wa"] is None


async def test_menyimpan_ulang_nomor_sendiri_tetap_boleh(masuk):
    adm = await masuk("ADMIN")
    uid = (await adm.post("/users", json={**DOKTER, "no_wa": "081234567890"})).json()["id"]
    for bentuk in ("081234567890", "+62 812 3456 7890"):
        r = await adm.put(f"/users/{uid}", json={"no_wa": bentuk, "nama": "dr. Rina Wati, Sp.PK"})
        assert r.status_code == 200 and r.json()["no_wa"] == "6281234567890", r.text


async def test_banyak_akun_tanpa_nomor_tidak_saling_bentrok(masuk):
    adm = await masuk("ADMIN")
    for i in range(3):
        r = await adm.post("/users", json={**DOKTER, "username": f"dr_tanpa_{i}"})
        assert r.status_code == 201 and r.json()["no_wa"] is None


async def test_bentrok_yang_lolos_pemeriksaan_awal_tetap_dijawab_no_wa_dipakai(masuk, monkeypatch):
    """Dua admin menyimpan nomor yang sama bersamaan: indeks unik di database yang menolak."""
    import lis.api.users as api_users

    async def _lewati(*_a, **_k):
        return None

    monkeypatch.setattr(api_users, "_pastikan_no_wa_unik", _lewati)
    adm = await masuk("ADMIN")
    assert (await adm.post("/users", json={**DOKTER, "no_wa": "081234567890"})).status_code == 201
    r = await adm.post("/users", json={**DOKTER, "username": "dr_bayu", "no_wa": "6281234567890"})
    assert r.status_code == 409 and r.json() == {"detail": DIPAKAI, "kode": "NO_WA_DIPAKAI"}
    uid = (await adm.post("/users", json={**DOKTER, "username": "dr_sari"})).json()["id"]
    r = await adm.put(f"/users/{uid}", json={"no_wa": "081234567890"})
    assert r.status_code == 409 and r.json() == {"detail": DIPAKAI, "kode": "NO_WA_DIPAKAI"}


# ---------------------------------------------------------------- hak akses
@pytest.mark.parametrize("peran", ["DOKTER_PK", "ANALIS", "KOORDINATOR", "KASIR"])
async def test_hanya_admin_yang_boleh_membaca_dan_mengubah_nomor_wa(masuk, peran):
    target = await buat_user("DOKTER_PK", "dr_target", no_wa="628123456789")
    c = await masuk(peran)
    r = await c.get("/users")
    assert r.status_code == 403 and "628123456789" not in r.text
    r = await c.put(f"/users/{target}", json={"no_wa": "081299998888"})
    assert r.status_code == 403
    r = await c.post("/users", json={**DOKTER, "no_wa": "081299998888"})
    assert r.status_code == 403


async def test_pemilik_akun_tidak_boleh_mengubah_nomornya_sendiri(masuk, db):
    c = await masuk("DOKTER_PK")
    saya = (await c.get("/auth/saya")).json()
    assert (await c.put(f"/users/{saya['id']}", json={"no_wa": "081299998888"})).status_code == 403
    tersimpan = (await db.execute(text("SELECT no_wa FROM users WHERE id=:i"), {"i": saya["id"]})).scalar()
    assert tersimpan is None


async def test_pemilik_akun_melihat_nomor_lengkapnya_sendiri(client):
    await buat_user("DOKTER_PK", "dr_pemilik", no_wa="628123456789")
    r = await client.post("/auth/masuk", json={"username": "dr_pemilik", "password": PASSWORD_UJI})
    assert r.status_code == 200 and r.json()["no_wa"] == "628123456789"
    assert (await client.get("/auth/saya")).json()["no_wa"] == "628123456789"


# ---------------------------------------------------------------- penyamaran di jejak audit
async def test_audit_mencatat_perubahan_nomor_wa_dalam_bentuk_tersamar(masuk, db):
    """audit_log tidak bisa diubah atau dihapus, jadi nomor lengkap tidak pernah ditulis ke sana."""
    adm = await masuk("ADMIN")
    uid = (await adm.post("/users", json={**DOKTER, "no_wa": "081234567890"})).json()["id"]
    await adm.put(f"/users/{uid}", json={"no_wa": "082198765432"})
    await adm.put(f"/users/{uid}", json={"nama": "dr. Rina Wati, Sp.PK"})  # nomor tidak berubah: tidak dicatat
    detail = (await db.execute(text(
        "SELECT detail FROM audit_log WHERE tabel='users' AND ref_id=:i AND aksi='UBAH_MASTER' ORDER BY id"), {"i": uid}
    )).scalars().all()
    assert detail[0]["no_wa"] == {"lama": None, "baru": "6281•••••890"}
    assert detail[1]["no_wa"] == {"lama": "6281•••••890", "baru": "6282•••••432"}
    assert "no_wa" not in detail[2]
    semua = json.dumps(detail, ensure_ascii=False)
    assert "6281234567890" not in semua and "6282198765432" not in semua


# ---------------------------------------------------------------- migrasi 0013 naik dan turun
async def _kolom_no_wa():
    async with engine.connect() as conn:
        return (await conn.execute(text(
            "SELECT data_type, character_maximum_length, is_nullable FROM information_schema.columns "
            "WHERE table_schema='public' AND table_name='users' AND column_name='no_wa'"))).first()


async def _indeks_unik_no_wa():
    async with engine.connect() as conn:
        return (await conn.execute(text(
            "SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='users' "
            "AND indexname='uq_users_no_wa'"))).scalar()


def _alembic(*arg: str) -> None:
    r = subprocess.run([sys.executable, "-m", "alembic", *arg], cwd=BACKEND,
                       env={**os.environ, "DATABASE_URL": TEST_DB}, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr


async def test_migrasi_0013_bisa_naik_dan_turun():
    def _cek_naik(kolom, indeks):
        assert tuple(kolom) == ("character varying", 20, "YES")
        assert indeks is not None and "CREATE UNIQUE INDEX" in indeks
        assert "WHERE (no_wa IS NOT NULL)" in indeks

    _cek_naik(await _kolom_no_wa(), await _indeks_unik_no_wa())
    await engine.dispose()  # tidak ada koneksi pool yang menahan tabel users saat ALTER TABLE
    try:
        _alembic("downgrade", "0012")
        assert await _kolom_no_wa() is None
        assert await _indeks_unik_no_wa() is None
    finally:
        _alembic("upgrade", "head")
        await engine.dispose()  # koneksi lama menyimpan rencana query untuk bentuk tabel sebelum migrasi
    _cek_naik(await _kolom_no_wa(), await _indeks_unik_no_wa())
