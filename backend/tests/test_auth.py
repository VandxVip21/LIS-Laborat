from datetime import UTC, datetime, timedelta

from sqlalchemy import select, text, update

from lis.models import AuditLog, Sesi, User
from tests.conftest import PASSWORD_UJI, buat_user


async def test_masuk_berhasil_set_cookie(client):
    await buat_user("ANALIS")
    r = await client.post("/auth/masuk", json={"username": "u_analis", "password": PASSWORD_UJI})
    assert r.status_code == 200
    assert r.json()["peran"] == "ANALIS"
    cookie = r.headers["set-cookie"].lower()
    assert "lis_sesi=" in cookie and "httponly" in cookie and "samesite=strict" in cookie
    saya = await client.get("/auth/saya")
    assert saya.status_code == 200
    assert saya.json() == {"id": 1, "username": "u_analis", "nama": "Pengguna ANALIS", "peran": "ANALIS",
                           "wajib_ganti_password": False, "alasan_ganti_password": None, "mfa_aktif": False,
                           "wajib_mfa": False}


async def test_password_salah_401(client):
    await buat_user("ANALIS")
    r = await client.post("/auth/masuk", json={"username": "u_analis", "password": "salah"})
    assert r.status_code == 401
    assert (await client.get("/auth/saya")).status_code == 401


async def test_user_nonaktif_401(client):
    await buat_user("ANALIS", aktif=False)
    r = await client.post("/auth/masuk", json={"username": "u_analis", "password": PASSWORD_UJI})
    assert r.status_code == 401


async def test_kunci_setelah_5_gagal(client):
    await buat_user("ANALIS")
    for _ in range(5):
        await client.post("/auth/masuk", json={"username": "u_analis", "password": "salah"})
    r = await client.post("/auth/masuk", json={"username": "u_analis", "password": PASSWORD_UJI})
    assert r.status_code == 401
    assert "terkunci" in r.json()["detail"].lower()


async def test_gagal_direset_setelah_berhasil(client, db):
    await buat_user("ANALIS")
    for _ in range(4):
        await client.post("/auth/masuk", json={"username": "u_analis", "password": "salah"})
    assert (await client.post("/auth/masuk", json={"username": "u_analis", "password": PASSWORD_UJI})).status_code == 200
    assert (await db.execute(select(User.gagal_login))).scalar() == 0


async def test_sesi_kedaluwarsa_401(masuk, db):
    c = await masuk("ANALIS")
    await db.execute(update(Sesi).values(kedaluwarsa=datetime.now(UTC) - timedelta(minutes=1)))
    await db.commit()
    assert (await c.get("/auth/saya")).status_code == 401


async def test_sesi_diperpanjang(masuk, db):
    c = await masuk("ANALIS")
    await db.execute(update(Sesi).values(kedaluwarsa=datetime.now(UTC) + timedelta(minutes=5)))
    await db.commit()
    assert (await c.get("/auth/saya")).status_code == 200
    db.expire_all()
    sisa = (await db.execute(select(Sesi.kedaluwarsa))).scalar() - datetime.now(UTC)
    assert sisa > timedelta(hours=7)


async def test_permintaan_latar_tidak_memperpanjang_sesi(masuk, db):
    """Polling otomatis (header X-Lis-Latar) tidak boleh membuat sesi di PC yang ditinggal hidup terus."""
    c = await masuk("ANALIS")
    await db.execute(update(Sesi).values(kedaluwarsa=datetime.now(UTC) + timedelta(minutes=5)))
    await db.commit()
    r = await c.get("/auth/saya", headers={"X-Lis-Latar": "1"})
    assert r.status_code == 200
    db.expire_all()
    sisa = (await db.execute(select(Sesi.kedaluwarsa))).scalar() - datetime.now(UTC)
    assert sisa < timedelta(minutes=6)


async def test_keluar_menghapus_sesi(masuk, db):
    c = await masuk("ANALIS")
    assert (await c.post("/auth/keluar")).status_code == 204
    assert (await c.get("/auth/saya")).status_code == 401
    assert (await db.execute(text("SELECT count(*) FROM sesi"))).scalar() == 0


async def test_tanpa_header_csrf_403(masuk):
    c = await masuk("ANALIS")
    r = await c.post("/auth/keluar", headers={"X-Requested-With": ""})
    assert r.status_code == 403


async def test_butuh_peran_403(masuk):
    assert (await (await masuk("ANALIS")).get("/uji/admin-saja")).status_code == 403
    assert (await (await masuk("ADMIN")).get("/uji/admin-saja")).status_code == 200


async def test_tanpa_sesi_401(client):
    assert (await client.get("/uji/admin-saja")).status_code == 401


async def test_ganti_password(masuk, db):
    c = await masuk("ANALIS")
    r = await c.post("/auth/ganti-password", json={"lama": "keliru", "baru": "sandiBaru2026"})
    assert r.status_code == 409 and r.json()["kode"] == "PASSWORD_LAMA_SALAH"
    r = await c.post("/auth/ganti-password", json={"lama": PASSWORD_UJI, "baru": "pendek"})
    assert r.status_code == 422
    r = await c.post("/auth/ganti-password", json={"lama": PASSWORD_UJI, "baru": "sandiBaru2026"})
    assert r.status_code == 204


async def test_wajib_ganti_password_memblokir_endpoint_lain(app, db, client):
    await buat_user("ADMIN", wajib_ganti_password=True)
    r = await client.post("/auth/masuk", json={"username": "u_admin", "password": PASSWORD_UJI})
    assert r.json()["wajib_ganti_password"] is True
    r = await client.get("/uji/admin-saja")
    assert r.status_code == 403 and r.json()["kode"] == "WAJIB_GANTI_PASSWORD"
    await client.post("/auth/ganti-password", json={"lama": PASSWORD_UJI, "baru": "sandiBaru2026"})
    assert (await client.get("/uji/admin-saja")).status_code == 200


async def test_audit_masuk(masuk, db):
    await masuk("ANALIS")
    aksi = (await db.execute(select(AuditLog.aksi))).scalars().all()
    assert "MASUK" in aksi


def _cli(*arg):
    import os
    import subprocess
    import sys

    return subprocess.run([sys.executable, "-m", "lis.cli", *arg], capture_output=True, text=True,
                          env={**os.environ}, cwd=os.path.dirname(os.path.dirname(__file__)))


async def test_cli_buat_admin(client, db):
    r = _cli("buat-admin", "admin", "Admin Lab")
    assert r.returncode == 0, r.stderr
    password = r.stdout.strip().splitlines()[-1].split()[-1]
    m = await client.post("/auth/masuk", json={"username": "admin", "password": password})
    assert m.status_code == 200
    assert m.json()["peran"] == "ADMIN" and m.json()["wajib_ganti_password"] is True
    assert _cli("buat-admin", "admin", "Admin Lab").returncode != 0
