"""TOTP (RFC 6238, SHA1, 6 digit, 30 detik) untuk MFA. Tanpa dependensi luar."""
import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote


def rahasia_baru() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode()


def kode_totp(rahasia: str, langkah: int) -> str:
    kunci = base64.b32decode(rahasia + "=" * (-len(rahasia) % 8))
    d = hmac.new(kunci, struct.pack(">Q", langkah), hashlib.sha1).digest()
    o = d[-1] & 0x0F
    return f"{(struct.unpack('>I', d[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def cocokkan(rahasia: str, otp: str, langkah_terakhir: int | None, sekarang: float | None = None) -> int | None:
    """Langkah waktu yang cocok (toleransi ±30 detik), atau None. Langkah yang sudah dipakai ditolak (anti replay)."""
    otp = (otp or "").replace(" ", "").strip()
    t = int((sekarang if sekarang is not None else time.time()) // 30)
    for langkah in (t - 1, t, t + 1):
        if langkah_terakhir is not None and langkah <= langkah_terakhir:
            continue
        if hmac.compare_digest(kode_totp(rahasia, langkah), otp):
            return langkah
    return None


def uri(rahasia: str, akun: str, penerbit: str) -> str:
    p = quote(penerbit)
    return f"otpauth://totp/{p}:{quote(akun)}?secret={rahasia}&issuer={p}&digits=6&period=30"
