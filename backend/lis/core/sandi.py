"""Enkripsi kolom rahasia (mis. rahasia TOTP) dengan AES-GCM; kunci diturunkan dari SECRET_KEY."""
import base64
import hashlib
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from lis.core.config import get_settings


def _kunci() -> bytes:
    return hashlib.sha256(f"lis-kolom:{get_settings().secret_key}".encode()).digest()


def enkripsi(teks: str) -> str:
    nonce = os.urandom(12)
    return base64.b64encode(nonce + AESGCM(_kunci()).encrypt(nonce, teks.encode(), None)).decode()


def dekripsi(sandi: str) -> str:
    b = base64.b64decode(sandi)
    return AESGCM(_kunci()).decrypt(b[:12], b[12:], None).decode()
