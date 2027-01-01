from datetime import UTC, datetime

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from lis.api import wa
from lis.core.db import get_db
from lis.models import NilaiKritisLapor


def test_normalisasi_nomor():
    assert wa._normalisasi_nomor("089660688594") == "6289660688594"
    assert wa._normalisasi_nomor("6289660688594@c.us") == "6289660688594"
    assert wa._normalisasi_nomor("+62 896-6068-8594") == "6289660688594"


def test_parse_status():
    assert wa._parse_status("SETUJU") == "SETUJU"
    assert wa._parse_status("ok") == "SETUJU"
    assert wa._parse_status("minta ULANG") == "ULANG"
    assert wa._parse_status("terima kasih") == "CATATAN"
    assert wa._parse_status("") is None


class _Result:
    def __init__(self, nilai):
        self.nilai = nilai

    def scalars(self):
        return self

    def first(self):
        return self.nilai


class _Session:
    def __init__(self, lapor):
        self.lapor = lapor
        self.added = []
        self.committed = False

    async def execute(self, stmt):
        return _Result(self.lapor)

    def add(self, obj):
        self.added.append(obj)

    async def commit(self):
        self.committed = True


@pytest.fixture
def lapor():
    return NilaiKritisLapor(
        id=1,
        hasil_id=1,
        nilai="20",
        dilaporkan_ke="dr. Test",
        via="WA",
        wa_phone="6289660688594",
        wa_status="TERKIRIM",
        waktu_lapor=datetime.now(UTC),
        petugas_id=1,
    )


@pytest.fixture
def client(lapor):
    app = FastAPI()
    app.include_router(wa.router)
    sesi = _Session(lapor)

    async def _db():
        yield sesi

    app.dependency_overrides[get_db] = _db
    with TestClient(app) as c:
        yield c, sesi


def test_webhook_setuju(client, lapor):
    c, sesi = client
    r = c.post("/wa/webhook", json={
        "event": "message.received",
        "data": {"from": "6289660688594@c.us", "body": "SETUJU", "id": "msg-1"},
    })
    assert r.status_code == 200
    assert r.json()["wa_status"] == "SETUJU"
    assert lapor.wa_status == "SETUJU"
    assert lapor.wa_message_id == "msg-1"
    assert sesi.committed is True


def test_webhook_event_lain_diabaikan(client):
    c, _ = client
    r = c.post("/wa/webhook", json={"event": "connection.ready", "data": {}})
    assert r.status_code == 200
    assert r.json()["status"] == "ignored"


def test_webhook_ulang(client, lapor):
    c, sesi = client
    r = c.post("/wa/webhook", json={
        "event": "message.received",
        "data": {"from": "6289660688594@c.us", "body": "ULANG", "id": "msg-2"},
    })
    assert r.status_code == 200
    assert r.json()["wa_status"] == "ULANG"
    assert lapor.wa_status == "ULANG"
    assert lapor.wa_message_id == "msg-2"
    assert sesi.committed is True


def test_webhook_catatan_diterima(client, lapor):
    """Setiap balasan diproses; CATATAN artinya dokter menerima tapi tidak memberi keputusan."""
    c, sesi = client
    r = c.post("/wa/webhook", json={
        "event": "message.received",
        "data": {"from": "6289660688594@c.us", "body": "terima kasih, hasil normal", "id": "msg-3"},
    })
    assert r.status_code == 200
    assert r.json()["wa_status"] == "CATATAN"
    assert lapor.wa_status == "CATATAN"
    assert sesi.committed is True
