import os
import subprocess
import sys
from pathlib import Path

import httpx
import pytest

TEST_DB = os.environ.get("TEST_DATABASE_URL", "postgresql+asyncpg://lis:devpass@127.0.0.1:5434/lis_test")
os.environ["DATABASE_URL"] = TEST_DB
os.environ.setdefault("SECRET_KEY", "kunci-uji")

from sqlalchemy import text  # noqa: E402

from lis.core.db import SessionLocal, engine  # noqa: E402
from lis.main import create_app  # noqa: E402
from lis.seed import seed_master  # noqa: E402

# Hash argon2 ringan khusus tes (produksi memakai parameter bawaan argon2-cffi).
import argon2  # noqa: E402

import lis.core.security as _security  # noqa: E402

_security._ph = argon2.PasswordHasher(time_cost=1, memory_cost=1024, parallelism=1)

BACKEND = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session", autouse=True)
def skema():
    """Skema uji dibangun ulang sekali per sesi lewat migrasi Alembic."""
    import asyncio

    async def reset():
        async with engine.begin() as conn:
            await conn.execute(text("DROP SCHEMA public CASCADE"))
            await conn.execute(text("CREATE SCHEMA public"))
        await engine.dispose()

    asyncio.run(reset())
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND, check=True, env={**os.environ, "DATABASE_URL": TEST_DB},
    )


@pytest.fixture(autouse=True)
async def db_bersih(skema):
    async with engine.begin() as conn:
        tabel = (await conn.execute(text(
            "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> 'alembic_version'"
        ))).scalars().all()
        # audit_log menolak TRUNCATE (temuan T3); pemilik tabel mematikan pelindungnya khusus untuk reset tes.
        await conn.execute(text("ALTER TABLE audit_log DISABLE TRIGGER audit_log_tolak_truncate"))
        await conn.execute(text(f"TRUNCATE {', '.join(tabel)} RESTART IDENTITY CASCADE"))
        await conn.execute(text("ALTER TABLE audit_log ENABLE TRIGGER audit_log_tolak_truncate"))
    async with SessionLocal() as s:
        await seed_master(s)
        await s.commit()
    yield


@pytest.fixture
async def db():
    async with SessionLocal() as s:
        yield s


@pytest.fixture(scope="session")
def app():
    from fastapi import APIRouter, Depends

    from lis.core.auth import butuh_peran

    a = create_app()
    uji = APIRouter()

    @uji.get("/uji/admin-saja")
    async def admin_saja(u=Depends(butuh_peran("ADMIN"))):
        return {"ok": True}

    a.include_router(uji, prefix="/api/v1")
    return a


PASSWORD_UJI = "rahasia123"


async def buat_user(peran: str, username: str | None = None, **kw) -> int:
    from sqlalchemy import select

    from lis.core.security import hash_password
    from lis.models import Role, User

    async with SessionLocal() as s:
        role_id = (await s.execute(select(Role.id).where(Role.kode == peran))).scalar_one()
        u = User(username=username or f"u_{peran.lower()}", nama=f"Pengguna {peran}",
                 password_hash=hash_password(PASSWORD_UJI), role_id=role_id, **kw)
        s.add(u)
        await s.commit()
        return u.id


def _klien(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test.local/api/v1",
        headers={"X-Requested-With": "lis"},
    )


@pytest.fixture
async def client(app):
    async with _klien(app) as c:
        yield c


@pytest.fixture
async def masuk(app):
    """masuk("ANALIS") -> klien yang sudah login sebagai user u_analis (dibuat bila belum ada)."""
    klien = []

    async def _masuk(peran: str, username: str | None = None) -> httpx.AsyncClient:
        from sqlalchemy import select

        from lis.models import User

        username = username or f"u_{peran.lower()}"
        async with SessionLocal() as s:
            ada = (await s.execute(select(User.id).where(User.username == username))).first()
        if not ada:
            await buat_user(peran, username)
        c = _klien(app)
        klien.append(c)
        r = await c.post("/auth/masuk", json={"username": username, "password": PASSWORD_UJI})
        assert r.status_code == 200, r.text
        return c

    yield _masuk
    for c in klien:
        await c.aclose()


SITI = {"no_rm": "045821", "nik": "3279000000000001", "nama": "Siti Aminah", "jk": "P", "tgl_lahir": "1972-03-15"}


async def id_tes(c: httpx.AsyncClient, *kode: str) -> list[int]:
    semua = {t["kode"]: t["id"] for t in (await c.get("/master/pemeriksaan")).json()}
    return [semua[k] for k in kode]


async def buat_order_uji(c: httpx.AsyncClient, kode=("DL", "GDS"), prioritas="RUTIN", pasien=None) -> dict:
    """Pasien (default Siti Aminah, P 54 th) + order lewat API. Mengembalikan OrderDetail."""
    pasien = pasien or SITI
    ada = (await c.get("/pasien", params={"q": pasien["no_rm"]})).json()
    pid = ada[0]["id"] if ada else (await c.post("/pasien", json=pasien)).json()["id"]
    r = await c.post("/order", json={"pasien_id": pid, "test_ids": await id_tes(c, *kode), "prioritas": prioritas})
    assert r.status_code == 201, r.text
    return r.json()


async def hasil_order(c: httpx.AsyncClient, order_id: int) -> dict[str, dict]:
    """{kode: HasilBaris} untuk satu order."""
    r = await c.get(f"/hasil/order/{order_id}")
    assert r.status_code == 200, r.text
    return {h["kode"]: h for h in r.json()}


async def terima_tabung(c: httpx.AsyncClient, order_id: int) -> None:
    """Scan penerimaan semua tabung order yang belum diterima (hasil hanya boleh diisi dari tabung yang sudah di lab)."""
    for sp in (await c.get(f"/order/{order_id}")).json()["spesimen"]:
        if sp["status"] in ("MENUNGGU", "DIAMBIL"):
            r = await c.post("/spesimen/terima", json={"barcode": sp["barcode"]})
            assert r.status_code == 200, r.text


async def isi(c: httpx.AsyncClient, order_id: int, nilai: dict[str, str | None], alasan: str | None = None):
    """Analis mengisi hasil; tabung yang belum diterima discan dulu seperti alur kerja sebenarnya."""
    await terima_tabung(c, order_id)
    baris = await hasil_order(c, order_id)
    entri = [{"hasil_id": baris[k]["id"], "nilai": v, **({"alasan": alasan} if alasan else {})}
             for k, v in nilai.items()]
    return await c.post(f"/hasil/order/{order_id}", json={"entri": entri})
