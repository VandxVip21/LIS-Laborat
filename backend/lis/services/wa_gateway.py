"""MultiWA Gateway Service untuk integrasi WhatsApp dengan LIS.

Memakai stdlib urllib (dijalankan di thread) agar tidak menambah dependensi.
"""
import asyncio
import json
import urllib.error
import urllib.request
from typing import Optional

from lis.core.errors import TidakValid


class MultiWAGateway:
    """Service wrapper untuk MultiWA API gateway."""

    def __init__(
        self,
        base_url: str = "http://157.20.97.106:3333/api/v1",
        api_key: Optional[str] = None,
        profile_id: Optional[str] = None,
        timeout: float = 30.0,
    ):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.profile_id = profile_id
        self.timeout = timeout

    def _headers(self) -> dict:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["x-api-key"] = self.api_key
        return headers

    def _post(self, url: str, payload: dict) -> tuple[int, str]:
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers=self._headers(),
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                return resp.status, resp.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode("utf-8", errors="replace")

    async def send_message(self, to: str, text: str) -> dict:
        """Kirim pesan WA teks ke nomor tertentu."""
        if not self.profile_id:
            raise TidakValid("NO_PROFILE", "profileId harus dikonfigurasi")
        if not self.api_key:
            raise TidakValid("NO_API_KEY", "WA API key harus dikonfigurasi")

        payload = {"profileId": self.profile_id, "to": to, "text": text}
        url = f"{self.base_url}/messages/text"
        status, body = await asyncio.to_thread(self._post, url, payload)

        if status in (200, 201):
            try:
                return json.loads(body) if body else {}
            except json.JSONDecodeError:
                return {}
        if status == 401:
            raise TidakValid("WA_AUTH_ERROR", "Kunci API MultiWA tidak valid (401).")
        if status == 403:
            raise TidakValid("WA_FORBIDDEN", "Akses MultiWA ditolak (403): cek scope API key / role.")
        if status == 429:
            raise TidakValid("DAILY_LIMIT", "Limit harian MultiWA tercapai (429).")
        if status == 504:
            raise TidakValid("WA_TIMEOUT", "Gateway MultiWA timeout (>30 detik).")
        raise TidakValid("WA_SEND_FAILED", f"Gagal kirim WA ({status}): {body[:200]}")
