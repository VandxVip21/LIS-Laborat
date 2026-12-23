import json

import pytest

from lis.core.config import Settings
from lis.core.errors import TidakValid
from lis.services.wa_gateway import MultiWAGateway


def test_nomor_dokter_e164():
    s = Settings(wa_nomor_dokter="089660688594")
    assert s.nomor_dokter_e164() == "6289660688594"


@pytest.mark.asyncio
async def test_send_message_validasi_konfigurasi():
    gw = MultiWAGateway(api_key="abc")
    with pytest.raises(TidakValid, match="profileId"):
        await gw.send_message("6289660688594", "tes")
    gw2 = MultiWAGateway(profile_id="p1")
    with pytest.raises(TidakValid, match="WA API key"):
        await gw2.send_message("6289660688594", "tes")


@pytest.mark.asyncio
async def test_send_message_payload_dan_respons(monkeypatch):
    gw = MultiWAGateway(base_url="http://wa.test/api/v1", api_key="kunci", profile_id="prof-1")
    tangkapan = {}

    def palsu(url, payload):
        tangkapan["url"] = url
        tangkapan["payload"] = payload
        return 201, json.dumps({"id": "pesan-1"})

    monkeypatch.setattr(gw, "_post", palsu)
    hasil = await gw.send_message("6289660688594", "Nilai kritis")
    assert hasil == {"id": "pesan-1"}
    assert tangkapan["url"] == "http://wa.test/api/v1/messages/text"
    assert tangkapan["payload"] == {
        "profileId": "prof-1",
        "to": "6289660688594",
        "text": "Nilai kritis",
    }


@pytest.mark.asyncio
@pytest.mark.parametrize("status, kode", [(401, "WA_AUTH_ERROR"), (403, "WA_FORBIDDEN"), (429, "DAILY_LIMIT"), (504, "WA_TIMEOUT"), (500, "WA_SEND_FAILED")])
async def test_send_message_galat(monkeypatch, status, kode):
    gw = MultiWAGateway(api_key="kunci", profile_id="prof-1")
    monkeypatch.setattr(gw, "_post", lambda url, payload: (status, "galat"))
    with pytest.raises(TidakValid) as e:
        await gw.send_message("6289660688594", "tes")
    assert e.value.kode == kode
