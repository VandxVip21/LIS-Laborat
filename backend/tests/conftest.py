import os

import httpx
import pytest

os.environ.setdefault(
    "DATABASE_URL",
    os.environ.get("TEST_DATABASE_URL", "postgresql+asyncpg://lis:devpass@127.0.0.1:5434/lis_test"),
)
os.environ.setdefault("SECRET_KEY", "kunci-uji")

from lis.main import create_app  # noqa: E402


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
