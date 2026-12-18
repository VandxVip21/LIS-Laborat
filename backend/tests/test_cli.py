import os
import subprocess
import sys

from tests.conftest import BACKEND, TEST_DB


def _lis(*args: str, **env: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, "-m", "lis.cli", *args], cwd=BACKEND, capture_output=True, text=True,
                          env={**os.environ, "DATABASE_URL": TEST_DB, **env})


async def test_buat_user_dengan_peran_dan_password_awal(client):
    r = _lis("buat-user", "dr_pk", "dr. Uji, Sp.PK", "--peran", "DOKTER_PK", "--no-sip", "SIP-1",
             LIS_PASSWORD_AWAL="awalan12345")
    assert r.returncode == 0, r.stderr
    assert "awalan12345" not in r.stdout
    m = await client.post("/auth/masuk", json={"username": "dr_pk", "password": "awalan12345"})
    assert m.status_code == 200, m.text
    assert m.json()["peran"] == "DOKTER_PK" and m.json()["wajib_ganti_password"] is True


async def test_buat_user_tanpa_env_mencetak_password_acak(client):
    r = _lis("buat-user", "kasir1", "Kasir Satu", "--peran", "KASIR")
    assert r.returncode == 0, r.stderr
    pw = r.stdout.strip().splitlines()[-1].removeprefix("password: ")
    assert (await client.post("/auth/masuk", json={"username": "kasir1", "password": pw})).status_code == 200


def test_buat_user_peran_tidak_dikenal_gagal():
    r = _lis("buat-user", "x_user", "X", "--peran", "PRESIDEN")
    assert r.returncode != 0


def test_alat_profil_mencetak_daftar():
    r = _lis("alat", "profil")
    assert r.returncode == 0, r.stderr
    assert "sysmex-xn" in r.stdout and "mindray-bc" in r.stdout and "HL7" in r.stdout


async def test_alat_jalankan_dan_simulasi_mengisi_hasil(masuk):
    """Proses layanan sungguhan (lis alat jalankan) menerima hasil dari simulator (lis alat simulasi)."""
    import asyncio
    import socket

    from tests.conftest import buat_order_uji, hasil_order, terima_tabung
    from tests.test_alat_alur import _alat

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    admin = await masuk("ADMIN")
    o = await buat_order_uji(await masuk("SAMPLING"))
    await terima_tabung(await masuk("ANALIS"), o["id"])
    bc = {x["tipe_kode"]: x["barcode"] for x in o["spesimen"]}
    await _alat(admin, port=str(port))
    env = {**os.environ, "DATABASE_URL": TEST_DB}
    layanan = await asyncio.create_subprocess_exec(sys.executable, "-m", "lis.cli", "alat", "jalankan", "--host",
                                                   "127.0.0.1", cwd=BACKEND, env=env,
                                                   stderr=asyncio.subprocess.PIPE)
    try:
        for _ in range(100):
            await asyncio.sleep(0.1)
            try:
                _, w = await asyncio.open_connection("127.0.0.1", port)
                w.close()
                break
            except OSError:
                continue
        sim = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "lis.cli", "alat", "simulasi", "--profil", "sysmex-xn", "--port", str(port),
            "--barcode", bc["EDTA"], "--query", cwd=BACKEND, env=env, stdout=asyncio.subprocess.PIPE)
        out, _ = await asyncio.wait_for(sim.communicate(), 30)
        assert sim.returncode == 0
        assert "^^^^HGB^1" in out.decode()
        a = await masuk("ANALIS")
        for _ in range(50):
            if (await hasil_order(a, o["id"]))["HGB"]["nilai"]:
                break
            await asyncio.sleep(0.1)
        assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"
    finally:
        layanan.terminate()
        _, err = await asyncio.wait_for(layanan.communicate(), 15)
    assert layanan.returncode == 0, err.decode()[-2000:]


async def test_inventory_harian_menandai_batch_lewat_ed(db):
    from sqlalchemy import text

    from lis.seed import seed_inventory_contoh

    await seed_inventory_contoh(db)
    await db.execute(text("UPDATE inv_batch SET tgl_expired = current_date - 1 WHERE no_lot = 'LY2610'"))
    await db.commit()
    r = _lis("inventory", "harian")
    assert r.returncode == 0, r.stderr
    assert "1 batch dan 0 vial ditandai kedaluwarsa" in r.stdout and "stok menipis" in r.stdout
    assert (await db.execute(text("SELECT status FROM inv_batch WHERE no_lot = 'LY2610'"))).scalar() == "KADALUARSA"
    assert (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi = 'INVENTORY_HARIAN'"))).scalar() == 1
