"""Temuan audit prioritas rendah (manual Bab 28.3) yang ada di backend."""
from sqlalchemy import text

from tests.conftest import PASSWORD_UJI, buat_user, hasil_order, isi


# ------------------------------------------------- akun tidak aktif dinonaktifkan otomatis
async def _lama(db, username, hari):
    await db.execute(text("UPDATE users SET terakhir_login = now() - make_interval(days => :h), "
                          "created_at = now() - make_interval(days => :h) WHERE username=:u"), {"h": hari, "u": username})
    await db.commit()


async def test_akun_lama_tidak_dipakai_dinonaktifkan_saat_masuk(client, db):
    await buat_user("ANALIS", "lama")
    await _lama(db, "lama", 100)  # batas bawaan 90 hari
    r = await client.post("/auth/masuk", json={"username": "lama", "password": PASSWORD_UJI})
    assert r.status_code == 401 and r.json()["kode"] == "AKUN_NONAKTIF_OTOMATIS", r.text
    assert "90 hari" in r.json()["detail"]
    assert (await db.execute(text("SELECT aktif FROM users WHERE username='lama'"))).scalar() is False
    n = (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='NONAKTIF_OTOMATIS'"))).scalar()
    assert n == 1


async def test_password_salah_pada_akun_lama_tidak_membuka_informasi(client, db):
    await buat_user("ANALIS", "lama")
    await _lama(db, "lama", 100)
    r = await client.post("/auth/masuk", json={"username": "lama", "password": "salah-salah"})
    assert r.json()["kode"] == "MASUK_GAGAL"


async def test_akun_admin_tidak_dinonaktifkan_otomatis(client, db):
    await buat_user("ADMIN", "adm_lama")
    await _lama(db, "adm_lama", 400)
    assert (await client.post("/auth/masuk", json={"username": "adm_lama", "password": PASSWORD_UJI})).status_code == 200


async def test_akun_yang_diaktifkan_lagi_bisa_masuk(client, masuk, db):
    uid = await buat_user("ANALIS", "lama")
    await _lama(db, "lama", 100)
    await client.post("/auth/masuk", json={"username": "lama", "password": PASSWORD_UJI})
    adm = await masuk("ADMIN")
    assert (await adm.put(f"/users/{uid}", json={"aktif": True})).status_code == 200
    assert (await client.post("/auth/masuk", json={"username": "lama", "password": PASSWORD_UJI})).status_code == 200


async def test_tugas_harian_menonaktifkan_akun_lama(db):
    from lis.services.akun import nonaktifkan_tidak_aktif

    await buat_user("ANALIS", "lama")
    await buat_user("ANALIS", "baru")
    await buat_user("ADMIN", "adm_lama")
    await _lama(db, "lama", 100)
    await _lama(db, "adm_lama", 100)
    assert await nonaktifkan_tidak_aktif(db) == ["lama"]
    await db.commit()
    aktif = dict((await db.execute(text("SELECT username, aktif FROM users"))).all())
    assert aktif == {"lama": False, "baru": True, "adm_lama": True}


# ------------------------------------------------- data pasien diubah setelah hasil ada
async def test_ubah_jenis_kelamin_menghitung_ulang_flag_hasil_belum_validasi(masuk, db):
    from tests.conftest import buat_order_uji

    s = await masuk("SAMPLING")
    o = await buat_order_uji(s, pasien={"no_rm": "RM-55", "nama": "Uji Rujukan", "jk": "L", "tgl_lahir": "1990-01-01"})
    a = await masuk("ANALIS")
    await isi(a, o["id"], {"HGB": "12.4"})
    sebelum = (await hasil_order(a, o["id"]))["HGB"]
    assert (sebelum["flag"], sebelum["rujukan_teks"]) == ("L", "13.0 - 17.0")
    pid = (await s.get(f"/order/{o['id']}")).json()["pasien"]["id"]
    assert (await s.put(f"/pasien/{pid}", json={"jk": "P"})).status_code == 200  # salah input: pasien perempuan
    sesudah = (await hasil_order(a, o["id"]))["HGB"]
    assert (sesudah["flag"], sesudah["rujukan_teks"], sesudah["status"]) == ("N", "12.0 - 15.0", "DRAFT")
    riwayat = (await db.execute(text("SELECT alasan FROM hasil_riwayat WHERE hasil_id=:h ORDER BY id DESC LIMIT 1"),
                                {"h": sesudah["id"]})).scalar()
    assert "data pasien diubah" in riwayat


async def test_ubah_data_pasien_mengembalikan_hasil_terverifikasi_yang_flagnya_berubah(masuk, db):
    from tests.test_hasil_alur import _terverifikasi

    o, a, h, d = await _terverifikasi(masuk)  # Siti Aminah (P), HGB 12.4 -> N
    s = await masuk("SAMPLING")
    pid = (await s.get(f"/order/{o['id']}")).json()["pasien"]["id"]
    assert (await s.put(f"/pasien/{pid}", json={"jk": "L"})).status_code == 200
    baru = await hasil_order(a, o["id"])
    assert (baru["HGB"]["flag"], baru["HGB"]["status"]) == ("L", "DRAFT")  # flag berubah: verifikasi ulang
    assert baru["GDS"]["status"] == "VERIFIKASI"  # flag tidak berubah: tetap


async def test_ubah_data_pasien_tidak_mengubah_hasil_tervalidasi(masuk, db):
    from tests.test_hasil_alur import _selesai

    o, a, h, d = await _selesai(masuk)
    s = await masuk("SAMPLING")
    pid = (await s.get(f"/order/{o['id']}")).json()["pasien"]["id"]
    assert (await s.put(f"/pasien/{pid}", json={"jk": "L"})).status_code == 200
    hg = (await hasil_order(a, o["id"]))["HGB"]
    assert (hg["flag"], hg["status"]) == ("N", "VALIDASI")


def test_cli_akun_nonaktifkan_lama():
    import os
    import subprocess
    import sys

    from tests.conftest import BACKEND, TEST_DB

    r = subprocess.run([sys.executable, "-m", "lis.cli", "akun", "nonaktifkan-lama"], cwd=BACKEND,
                       env={**os.environ, "DATABASE_URL": TEST_DB}, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert "akun dinonaktifkan" in r.stdout
