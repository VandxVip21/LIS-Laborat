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
        await conn.execute(text(f"TRUNCATE {', '.join(tabel)} RESTART IDENTITY CASCADE"))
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
    return create_app()


@pytest.fixture
async def client(app):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://test/api/v1", headers={"X-Requested-With": "lis"}
    ) as c:
        yield c
