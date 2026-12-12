"""Temuan audit T10: kebijakan password, MFA (TOTP) untuk peran berisiko tinggi, tinjauan akun."""
import time

import pytest
from sqlalchemy import text

from lis.core.totp import kode_totp
from tests.conftest import PASSWORD_UJI, buat_user


async def _aksi(db, aksi):
    return (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi=:a"), {"a": aksi})).scalar()


async def _atur(db, kunci, nilai):
    await db.execute(text("INSERT INTO pengaturan(kunci, nilai) VALUES (:k, :v) "
                          "ON CONFLICT (kunci) DO UPDATE SET nilai = :v"), {"k": kunci, "v": nilai})
    await db.commit()


# ---------------------------------------------------------------- password
@pytest.mark.parametrize("baru", ["pendek1", "hanyahurufsaja", "1234567890", "u_analis2026x", "password123"])
async def test_password_baru_harus_kuat(masuk, baru):
    c = await masuk("ANALIS")
    r = await c.post("/auth/ganti-password", json={"lama": PASSWORD_UJI, "baru": baru})
    assert r.status_code == 422 and r.json()["kode"] == "PASSWORD_LEMAH", r.text


async def test_password_kuat_diterima(masuk):
    c = await masuk("ANALIS")
    assert (await c.post("/auth/ganti-password", json={"lama": PASSWORD_UJI, "baru": "Lab-sehat-2026"})).status_code == 204


async def test_password_tidak_boleh_mengulang_lima_terakhir(masuk):
    c = await masuk("ANALIS")
    assert (await c.post("/auth/ganti-password", json={"lama": PASSWORD_UJI, "baru": "sandiPertama1"})).status_code == 204
    assert (await c.post("/auth/ganti-password", json={"lama": "sandiPertama1", "baru": "sandiKedua22"})).status_code == 204
    for lama in (PASSWORD_UJI, "sandiPertama1", "sandiKedua22"):
        r = await c.post("/auth/ganti-password", json={"lama": "sandiKedua22", "baru": lama})
        assert r.status_code == 409 and r.json()["kode"] == "PASSWORD_PERNAH_DIPAKAI"


async def test_password_kedaluwarsa_wajib_diganti(client, db):
    uid = await buat_user("ANALIS")
    await db.execute(text("UPDATE users SET password_diganti_at = now() - interval '91 days' WHERE id=:i"), {"i": uid})
    await db.commit()
    r = await client.post("/auth/masuk", json={"username": "u_analis", "password": PASSWORD_UJI})
    assert r.status_code == 200 and r.json()["wajib_ganti_password"] is True
    assert r.json()["alasan_ganti_password"] == "KEDALUWARSA"


async def test_masa_berlaku_nol_berarti_tidak_kedaluwarsa(client, db):
    uid = await buat_user("ANALIS")
    await db.execute(text("UPDATE users SET password_diganti_at = now() - interval '400 days' WHERE id=:i"), {"i": uid})
    await db.commit()
    await _atur(db, "masa_berlaku_password_hari", "0")
    r = await client.post("/auth/masuk", json={"username": "u_analis", "password": PASSWORD_UJI})
    assert r.json()["wajib_ganti_password"] is False


async def test_admin_membuat_user_dengan_password_lemah_ditolak(masuk):
    adm = await masuk("ADMIN")
    r = await adm.post("/users", json={"username": "rina", "nama": "Rina", "peran": "ANALIS", "password": "rina12345"})
    assert r.status_code == 422 and r.json()["kode"] == "PASSWORD_LEMAH"


async def test_admin_membuka_akun_terkunci(masuk, client, db):
    uid = await buat_user("ANALIS")
    for _ in range(5):
        await client.post("/auth/masuk", json={"username": "u_analis", "password": "salah"})
    assert (await client.post("/auth/masuk", json={"username": "u_analis", "password": PASSWORD_UJI})).status_code == 401
    adm = await masuk("ADMIN")
    daftar = {u["username"]: u for u in (await adm.get("/users")).json()}
    assert daftar["u_analis"]["terkunci"] is True
    assert (await adm.post(f"/users/{uid}/buka-kunci")).status_code == 200
    assert (await client.post("/auth/masuk", json={"username": "u_analis", "password": PASSWORD_UJI})).status_code == 200
    assert await _aksi(db, "BUKA_KUNCI") == 1


async def test_daftar_user_untuk_tinjauan_akses(masuk):
    adm = await masuk("ADMIN")
    await buat_user("KASIR")
    u = {x["username"]: x for x in (await adm.get("/users")).json()}
    assert u["u_admin"]["terakhir_login"] is not None and u["u_kasir"]["terakhir_login"] is None
    assert u["u_admin"]["mfa_aktif"] is False


# ---------------------------------------------------------------- MFA
async def _aktifkan_mfa(c) -> str:
    r = await c.post("/auth/mfa/mulai")
    assert r.status_code == 200, r.text
    rahasia = r.json()["rahasia"]
    assert r.json()["uri"].startswith("otpauth://totp/")
    r = await c.post("/auth/mfa/aktifkan", json={"otp": kode_totp(rahasia, int(time.time()) // 30)})
    assert r.status_code == 200, r.text
    return rahasia


async def test_admin_dan_dokter_wajib_mfa_bila_diatur(masuk, db):
    await _atur(db, "wajib_mfa", "1")
    adm = await masuk("ADMIN")
    saya = (await adm.get("/auth/saya")).json()
    assert saya["wajib_mfa"] is True and saya["mfa_aktif"] is False
    r = await adm.get("/users")
    assert r.status_code == 403 and r.json()["kode"] == "WAJIB_MFA"
    a = await masuk("ANALIS")
    assert (await a.get("/auth/saya")).json()["wajib_mfa"] is False
    assert (await a.get("/hasil/daftar", params={"tahap": "isi"})).status_code == 200


async def test_aktivasi_mfa_lalu_masuk_dengan_otp(masuk, client, db):
    await _atur(db, "wajib_mfa", "1")
    adm = await masuk("ADMIN")
    r = await adm.post("/auth/mfa/mulai")
    rahasia = r.json()["rahasia"]
    assert (await adm.post("/auth/mfa/aktifkan", json={"otp": "000000"})).status_code == 422
    langkah = int(time.time()) // 30
    assert (await adm.post("/auth/mfa/aktifkan", json={"otp": kode_totp(rahasia, langkah)})).status_code == 200
    assert (await adm.get("/users")).status_code == 200
    assert await _aksi(db, "MFA_AKTIF") == 1
    tersimpan = (await db.execute(text("SELECT totp_rahasia FROM users WHERE username='u_admin'"))).scalar()
    assert rahasia not in tersimpan, "rahasia TOTP disimpan terenkripsi"

    login = {"username": "u_admin", "password": PASSWORD_UJI}
    r = await client.post("/auth/masuk", json=login)
    assert r.status_code == 401 and r.json()["kode"] == "OTP_DIPERLUKAN"
    r = await client.post("/auth/masuk", json={**login, "otp": "123456"})
    assert r.status_code == 401 and r.json()["kode"] == "MASUK_GAGAL"
    # Kode yang sama dengan saat aktivasi tidak boleh dipakai ulang.
    r = await client.post("/auth/masuk", json={**login, "otp": kode_totp(rahasia, langkah)})
    assert r.status_code == 401
    r = await client.post("/auth/masuk", json={**login, "otp": kode_totp(rahasia, langkah + 1)})
    assert r.status_code == 200, r.text


async def test_admin_mereset_mfa_pengguna_lain(masuk, db):
    d = await masuk("DOKTER_PK")
    await _aktifkan_mfa(d)
    adm = await masuk("ADMIN")
    did = (await d.get("/auth/saya")).json()["id"]
    assert (await adm.post(f"/users/{did}/reset-mfa")).status_code == 200
    u = {x["username"]: x for x in (await adm.get("/users")).json()}
    assert u["u_dokter_pk"]["mfa_aktif"] is False
    assert await _aksi(db, "RESET_MFA") == 1


def test_kode_totp_sesuai_rfc6238():
    # Vektor uji RFC 6238 (SHA1, rahasia "12345678901234567890", T=59 detik -> 94287082, 6 digit terakhir).
    import base64

    rahasia = base64.b32encode(b"12345678901234567890").decode()
    assert kode_totp(rahasia, 59 // 30) == "287082"
