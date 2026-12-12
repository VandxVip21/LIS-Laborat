import hashlib
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

_ph = PasswordHasher()


def hash_password(p: str) -> str:
    return _ph.hash(p)


def verify_password(h: str, p: str) -> bool:
    try:
        return _ph.verify(h, p)
    except (VerificationError, InvalidHashError):
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def buat_token() -> tuple[str, str]:
    """(token untuk cookie, hash untuk disimpan di tabel sesi)."""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


UMUM = {"password", "password1", "password123", "admin123", "admin12345", "qwerty123", "laboratorium", "12345678",
        "1234567890", "lis12345", "bismillah1", "indonesia1", "rumahsakit1"}


def cek_kekuatan(password: str, username: str) -> None:
    """Kebijakan password (temuan audit T10). 422 PASSWORD_LEMAH bila tidak memenuhi."""
    from lis.core.errors import TidakValid

    masalah = []
    if len(password) < 10:
        masalah.append("minimal 10 karakter")
    if not any(c.isalpha() for c in password) or not any(c.isdigit() for c in password):
        masalah.append("berisi huruf dan angka")
    if username and username.lower() in password.lower():
        masalah.append("tidak memuat username")
    if password.lower() in UMUM:
        masalah.append("bukan password yang umum dipakai")
    if masalah:
        raise TidakValid("PASSWORD_LEMAH", f"Password harus {', '.join(masalah)}.")
