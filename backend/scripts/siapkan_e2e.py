"""Siapkan database uji ujung ke ujung: kosongkan, migrasi, seed, dan buat satu akun per peran.

Hanya mau berjalan pada database yang namanya berakhiran _test, supaya tidak pernah
mengosongkan database produksi atau pengembangan karena salah DATABASE_URL.

    DATABASE_URL=postgresql+asyncpg://lis:devpass@127.0.0.1:5434/lis_test \
    LIS_PASSWORD_AWAL=awalan12345 uv run python scripts/siapkan_e2e.py
"""
import asyncio
import os
import subprocess
import sys
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.engine import make_url

BACKEND = Path(__file__).resolve().parents[1]
AKUN = [
    ("sampling1", "Petugas Sampling", "SAMPLING", None),
    ("analis1", "Analis Uji", "ANALIS", None),
    ("analis2", "Analis Verifikator", "ANALIS", None),
    ("drpk1", "dr. Validator Uji, Sp.PK", "DOKTER_PK", "SIP-PK-UJI"),
    ("admin1", "Admin Lab Uji", "ADMIN", None),
]


def main() -> None:
    url = os.environ.get("DATABASE_URL", "")
    if not (make_url(url).database or "").endswith("_test"):
        sys.exit(f"Menolak: database {make_url(url).database!r} bukan database uji (harus berakhiran _test).")
    if not os.environ.get("LIS_PASSWORD_AWAL"):
        sys.exit("Isi LIS_PASSWORD_AWAL untuk password awal akun uji.")

    from lis.core.db import engine

    async def kosongkan():
        async with engine.begin() as conn:
            await conn.execute(text("DROP SCHEMA public CASCADE"))
            await conn.execute(text("CREATE SCHEMA public"))
        await engine.dispose()

    asyncio.run(kosongkan())
    lis = [sys.executable, "-m", "lis.cli"]
    subprocess.run([*lis, "migrasi"], cwd=BACKEND, check=True)
    subprocess.run([*lis, "seed", "--contoh"], cwd=BACKEND, check=True)
    for username, nama, peran, sip in AKUN:
        subprocess.run([*lis, "buat-user", username, nama, "--peran", peran, *(["--no-sip", sip] if sip else [])],
                       cwd=BACKEND, check=True)


if __name__ == "__main__":
    main()
