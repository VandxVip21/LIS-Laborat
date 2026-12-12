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
