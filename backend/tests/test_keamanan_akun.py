"""Temuan audit T10: kebijakan password dan tinjauan akun."""
import pytest
from sqlalchemy import text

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


# ---------------------------------------------------------------- tanpa MFA
async def test_tidak_ada_verifikasi_dua_langkah(masuk, db):
    """MFA dihapus atas permintaan pengguna: admin dan dokter masuk dengan password saja."""
    for peran in ("ADMIN", "DOKTER_PK"):
        c = await masuk(peran)
        saya = (await c.get("/auth/saya")).json()
        assert "mfa_aktif" not in saya and "wajib_mfa" not in saya
    adm = await masuk("ADMIN")
    r = await adm.get("/users")
    assert r.status_code == 200 and "mfa_aktif" not in r.json()[0]
    assert (await adm.post("/auth/mfa/mulai")).status_code == 404
    assert "wajib_mfa" not in (await adm.get("/pengaturan")).json()
    kolom = (await db.execute(text("SELECT column_name FROM information_schema.columns "
                                   "WHERE table_name='users' AND column_name LIKE 'totp%'"))).scalars().all()
    assert kolom == []
