"""Temuan audit T4: server produksi menolak berjalan dengan konfigurasi tidak aman."""
import pytest

from lis.core.config import Settings, periksa_produksi


def test_pengembangan_boleh_kunci_bawaan():
    periksa_produksi(Settings(cookie_secure=False, secret_key="ganti-saya"))


@pytest.mark.parametrize("kunci", ["ganti-saya", "pendek", "kunci-uji"])
def test_produksi_menolak_kunci_lemah(kunci):
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        periksa_produksi(Settings(cookie_secure=True, secret_key=kunci))


def test_produksi_menolak_database_password_bawaan():
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        periksa_produksi(Settings(cookie_secure=True, secret_key="x" * 48,
                                  database_url="postgresql+asyncpg://lis:devpass@db:5432/lis"))


def test_produksi_dengan_konfigurasi_kuat():
    periksa_produksi(Settings(cookie_secure=True, secret_key="k" * 48,
                              database_url="postgresql+asyncpg://lis_app:Rahasia-Panjang-2026@db:5432/lis"))
