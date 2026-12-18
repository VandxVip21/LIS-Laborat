"""Temuan audit prioritas sedang (manual Bab 28.1)."""
from sqlalchemy import text

from tests.conftest import PASSWORD_UJI, _klien, buat_user


# ------------------------------------------------- sesi dan percobaan masuk
async def test_ganti_password_mengakhiri_sesi_lain(masuk, app):
    c1 = await masuk("ANALIS")
    async with _klien(app) as c2:
        assert (await c2.post("/auth/masuk", json={"username": "u_analis", "password": PASSWORD_UJI})).status_code == 200
        assert (await c1.post("/auth/ganti-password", json={"lama": PASSWORD_UJI, "baru": "Lab-sehat-2026"})).status_code == 204
        r = await c2.get("/auth/saya")
        assert r.status_code == 401 and r.json()["kode"] == "SESI_HABIS"
    assert (await c1.get("/auth/saya")).status_code == 200  # sesi yang mengganti password tetap jalan


async def test_percobaan_masuk_gagal_dibatasi_per_ip(client, db):
    await buat_user("ANALIS", "korban")
    for i in range(20):
        r = await client.post("/auth/masuk", json={"username": f"tebak{i}", "password": "salah-salah"})
        assert r.status_code == 401
    r = await client.post("/auth/masuk", json={"username": "korban", "password": PASSWORD_UJI})
    assert r.status_code == 429 and r.json()["kode"] == "TERLALU_BANYAK_PERCOBAAN", r.text
    n = (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='GAGAL_MASUK' AND user_id IS NULL"))).scalar()
    assert n == 20  # percobaan dengan username tak dikenal juga tercatat


async def test_percobaan_gagal_di_bawah_batas_tidak_memblokir(client):
    await buat_user("ANALIS", "korban")
    for i in range(19):
        await client.post("/auth/masuk", json={"username": f"tebak{i}", "password": "salah-salah"})
    assert (await client.post("/auth/masuk", json={"username": "korban", "password": PASSWORD_UJI})).status_code == 200


# ------------------------------------------------- kasir dan status bayar
async def test_kasir_hanya_mencetak_hasil_order_yang_lunas(masuk, db):
    from tests.test_hasil_alur import _selesai

    o, a, h, d = await _selesai(masuk)
    k = await masuk("KASIR")
    r = await k.get(f"/cetak/hasil/{o['id']}")
    assert r.status_code == 409 and r.json()["kode"] == "BELUM_LUNAS", r.text
    assert (await d.get(f"/cetak/hasil/{o['id']}")).status_code == 200  # dokter/analis tidak bergantung status bayar
    r = await k.post(f"/order/{o['id']}/lunas")
    assert r.status_code == 200, r.text
    assert r.json()["lunas_at"] is not None and r.json()["lunas_oleh"] == "Pengguna KASIR"
    assert (await k.get(f"/cetak/hasil/{o['id']}")).status_code == 200
    n = (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='TANDAI_LUNAS'"))).scalar()
    assert n == 1


async def test_kasir_tidak_bisa_membaca_hasil_di_halaman_hasil(masuk):
    from tests.conftest import buat_order_uji

    o = await buat_order_uji(await masuk("SAMPLING"))
    k = await masuk("KASIR")
    assert (await k.get(f"/hasil/order/{o['id']}")).status_code == 403


async def test_tanda_lunas_bisa_dibatalkan_dengan_alasan(masuk):
    from tests.conftest import buat_order_uji

    o = await buat_order_uji(await masuk("SAMPLING"))
    k = await masuk("KASIR")
    assert (await k.post(f"/order/{o['id']}/lunas")).status_code == 200
    r = await k.post(f"/order/{o['id']}/lunas", json={})
    assert r.status_code == 409 and r.json()["kode"] == "SUDAH_LUNAS"
    assert (await k.post(f"/order/{o['id']}/batal-lunas", json={"alasan": ""})).status_code == 422
    r = await k.post(f"/order/{o['id']}/batal-lunas", json={"alasan": "Salah order"})
    assert r.status_code == 200 and r.json()["lunas_at"] is None
    daftar = (await k.get("/order")).json()
    assert [x["lunas"] for x in daftar if x["id"] == o["id"]] == [False]


async def test_sampling_tidak_bisa_menandai_lunas(masuk):
    from tests.conftest import buat_order_uji

    s = await masuk("SAMPLING")
    o = await buat_order_uji(s)
    assert (await s.post(f"/order/{o['id']}/lunas")).status_code == 403


# ------------------------------------------------- IP alat yang diizinkan
async def _alat_ip(admin, ip):
    from tests.test_alat_alur import _alat

    aid = await _alat(admin)
    r = await admin.put(f"/master/alat/{aid}", json={"ip_diizinkan": ip})
    assert r.status_code == 200, r.text
    return aid, r.json()


async def test_sambungan_dari_ip_yang_tidak_diizinkan_ditolak(masuk, db):
    import asyncio

    from lis.alat import contoh
    from lis.alat.konektor import KonfigAlat, Konektor
    from lis.alat.simulator import kirim_astm
    from lis.core.db import SessionLocal
    from lis.models import Alat
    from tests.test_alat_alur import _siap

    admin, a, o, bc = await _siap(masuk)
    aid, _ = await _alat_ip(admin, "10.9.9.9")
    async with SessionLocal() as s:
        k = Konektor(KonfigAlat.dari(await s.get(Alat, aid)))
    await k.mulai()
    try:
        try:
            await asyncio.wait_for(kirim_astm("127.0.0.1", k.port, contoh.astm_sysmex(bc["EDTA"]), batas=1), 3)
        except (ConnectionError, TimeoutError, OSError):
            pass
        await k.tunggu_diam()
        await asyncio.sleep(0.2)
    finally:
        await k.berhenti()
    assert (await db.execute(text("SELECT count(*) FROM instrument_message"))).scalar() == 0
    log = (await db.execute(text("SELECT detail FROM audit_log WHERE aksi='ALAT_SAMBUNGAN_DITOLAK'"))).scalars().all()
    assert len(log) == 1 and log[0]["ip"] == "127.0.0.1"


async def test_sambungan_dari_ip_yang_diizinkan_diterima(masuk, db):
    from lis.alat import contoh
    from lis.alat.konektor import KonfigAlat, Konektor
    from lis.core.db import SessionLocal
    from lis.models import Alat
    from tests.conftest import hasil_order
    from tests.test_alat_alur import _kirim, _siap

    admin, a, o, bc = await _siap(masuk)
    aid, alat = await _alat_ip(admin, "192.168.1.0/24, 127.0.0.1")
    assert alat["ip_diizinkan"] == "192.168.1.0/24, 127.0.0.1"
    async with SessionLocal() as s:
        k = Konektor(KonfigAlat.dari(await s.get(Alat, aid)))
    await k.mulai()
    try:
        await _kirim(k, contoh.astm_sysmex(bc["EDTA"]))
    finally:
        await k.berhenti()
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"


async def test_ip_diizinkan_tidak_valid_ditolak(masuk):
    from tests.test_alat_alur import _alat

    admin = await masuk("ADMIN")
    aid = await _alat(admin)
    r = await admin.put(f"/master/alat/{aid}", json={"ip_diizinkan": "192.168.1.300"})
    assert r.status_code == 422


# ------------------------------------------------- stabilitas sampel
async def _order_diambil_jam_lalu(masuk, db, jam):
    from tests.conftest import buat_order_uji

    s = await masuk("SAMPLING")
    o = await buat_order_uji(s, ("DL",))
    bc = o["spesimen"][0]["barcode"]
    assert (await s.post("/spesimen/ambil", json={"barcode": bc})).status_code == 200
    await db.execute(text("UPDATE spesimen SET waktu_ambil = now() - make_interval(hours => :j) WHERE barcode=:b"),
                     {"j": jam, "b": bc})
    await db.commit()
    return o, bc


async def test_penerimaan_sampel_lewat_stabilitas_minta_konfirmasi(masuk, db):
    o, bc = await _order_diambil_jam_lalu(masuk, db, 30)  # EDTA stabil 24 jam
    a = await masuk("ANALIS")
    r = await a.post("/spesimen/terima", json={"barcode": bc})
    assert r.status_code == 409 and r.json()["kode"] == "LEWAT_STABILITAS", r.text
    assert "24 jam" in r.json()["detail"]
    r = await a.post("/spesimen/terima", json={"barcode": bc, "konfirmasi_stabilitas": True})
    assert r.status_code == 200
    n = (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='TERIMA_LEWAT_STABILITAS'"))).scalar()
    assert n == 1


async def test_penerimaan_sampel_masih_stabil_langsung_diterima(masuk, db):
    o, bc = await _order_diambil_jam_lalu(masuk, db, 20)
    a = await masuk("ANALIS")
    assert (await a.post("/spesimen/terima", json={"barcode": bc})).status_code == 200


async def test_sampel_lewat_stabilitas_bisa_ditolak_dengan_alasan_itu(masuk, db):
    o, bc = await _order_diambil_jam_lalu(masuk, db, 30)
    a = await masuk("ANALIS")
    await a.post("/spesimen/terima", json={"barcode": bc, "konfirmasi_stabilitas": True})
    r = await a.post("/spesimen/tolak", json={"barcode": bc, "alasan": "LEWAT_STABILITAS"})
    assert r.status_code == 200, r.text


async def test_hasil_dari_sampel_lewat_stabilitas_ditandai(masuk, db):
    from tests.conftest import hasil_order, isi

    o, bc = await _order_diambil_jam_lalu(masuk, db, 30)
    a = await masuk("ANALIS")
    await a.post("/spesimen/terima", json={"barcode": bc, "konfirmasi_stabilitas": True})
    assert (await isi(a, o["id"], {"HGB": "12.4"})).status_code == 200
    h = await hasil_order(a, o["id"])
    assert h["HGB"]["lewat_stabilitas"] is True
    assert h["WBC"]["lewat_stabilitas"] is False  # belum ada hasil: belum ada yang perlu ditandai


async def test_hasil_alat_dari_sampel_lewat_stabilitas_perlu_tindakan(masuk, db):
    from lis.alat import contoh
    from lis.alat.konektor import KonfigAlat, Konektor
    from lis.core.db import SessionLocal
    from lis.models import Alat
    from tests.conftest import hasil_order
    from tests.test_alat_alur import _alat, _kirim, _pesan

    o, bc = await _order_diambil_jam_lalu(masuk, db, 30)
    a = await masuk("ANALIS")
    await a.post("/spesimen/terima", json={"barcode": bc, "konfirmasi_stabilitas": True})
    aid = await _alat(await masuk("ADMIN"))
    async with SessionLocal() as s:
        k = Konektor(KonfigAlat.dari(await s.get(Alat, aid)))
    await k.mulai()
    try:
        await _kirim(k, contoh.astm_sysmex(bc))
    finally:
        await k.berhenti()
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"  # tetap disimpan, tapi ditandai
    [m] = await _pesan(db)
    assert m["perlu_tindakan"] is True
    assert any("stabilitas" in x["alasan"] for x in m["rincian"][0]["dilewati"])


# ------------------------------------------------- pasien ganda
BUDI = {"no_rm": "RM-9001", "nama": "Budi Santoso", "jk": "L", "tgl_lahir": "1980-02-03", "nik": "3201010101800001"}


async def test_pasien_dengan_nama_dan_tanggal_lahir_sama_minta_konfirmasi(masuk):
    c = await masuk("SAMPLING")
    assert (await c.post("/pasien", json=BUDI)).status_code == 201
    lain = {**BUDI, "no_rm": "RM-9002", "nama": "  budi   SANTOSO ", "nik": None}
    r = await c.post("/pasien", json=lain)
    assert r.status_code == 409 and r.json()["kode"] == "PASIEN_MIRIP", r.text
    assert [p["no_rm"] for p in r.json()["mirip"]] == ["RM-9001"]
    r = await c.post("/pasien", json={**lain, "konfirmasi_baru": True})
    assert r.status_code == 201


async def test_pasien_dengan_nik_sama_minta_konfirmasi(masuk):
    c = await masuk("SAMPLING")
    assert (await c.post("/pasien", json=BUDI)).status_code == 201
    r = await c.post("/pasien", json={**BUDI, "no_rm": "RM-9003", "nama": "Bayi Ny. Ani", "tgl_lahir": "2026-12-01"})
    assert r.status_code == 409 and r.json()["kode"] == "PASIEN_MIRIP"
    assert "NIK" in r.json()["detail"]


async def test_admin_menggabungkan_pasien_ganda(masuk, db):
    from tests.conftest import id_tes

    c = await masuk("SAMPLING")
    utama = (await c.post("/pasien", json=BUDI)).json()
    ganda = (await c.post("/pasien", json={**BUDI, "no_rm": "RM-9002", "nik": None, "konfirmasi_baru": True})).json()
    o = (await c.post("/order", json={"pasien_id": ganda["id"], "test_ids": await id_tes(c, "GDS")})).json()
    adm = await masuk("ADMIN")
    daftar = (await adm.get("/pasien/kemungkinan-ganda")).json()
    assert [sorted(p["no_rm"] for p in g["pasien"]) for g in daftar] == [["RM-9001", "RM-9002"]]
    assert (await c.post(f"/pasien/{ganda['id']}/gabung", json={"ke_id": utama["id"], "alasan": "x"})).status_code == 403
    r = await adm.post(f"/pasien/{ganda['id']}/gabung", json={"ke_id": utama["id"], "alasan": "Pasien sama, RM ganda"})
    assert r.status_code == 200, r.text
    assert (await adm.get(f"/order/{o['id']}")).json()["pasien"]["no_rm"] == "RM-9001"
    assert [p["no_rm"] for p in (await c.get("/pasien", params={"q": "Budi"})).json()] == ["RM-9001"]
    assert (await adm.get("/pasien/kemungkinan-ganda")).json() == []
    r = await adm.post(f"/pasien/{ganda['id']}/gabung", json={"ke_id": utama["id"], "alasan": "lagi"})
    assert r.status_code == 409 and r.json()["kode"] == "SUDAH_DIGABUNG"
    n = (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='GABUNG_PASIEN'"))).scalar()
    assert n == 1


async def test_order_baru_untuk_pasien_yang_sudah_digabung_ditolak(masuk):
    from tests.conftest import id_tes

    c = await masuk("SAMPLING")
    utama = (await c.post("/pasien", json=BUDI)).json()
    ganda = (await c.post("/pasien", json={**BUDI, "no_rm": "RM-9002", "nik": None, "konfirmasi_baru": True})).json()
    adm = await masuk("ADMIN")
    await adm.post(f"/pasien/{ganda['id']}/gabung", json={"ke_id": utama["id"], "alasan": "Pasien sama"})
    r = await c.post("/order", json={"pasien_id": ganda["id"], "test_ids": await id_tes(c, "GDS")})
    assert r.status_code == 409 and r.json()["kode"] == "PASIEN_DIGABUNG"


# ------------------------------------------------- Westgard lintas level dan dampak QC ditolak
async def _dua_level(masuk, db):
    from tests.test_qc import _material

    l1 = await _material(masuk, db)  # HGB mean 10 sd 0.5
    l2 = await _material(masuk, db, mean="15", sd="0.5", level="L2")
    return l1, l2


async def test_r4s_antar_level_menolak_run(masuk, db):
    l1, l2 = await _dua_level(masuk, db)
    a = await masuk("ANALIS")
    r = await a.post("/qc/hasil", json={"qc_material_id": l1, "nilai": "11.1"})  # z +2.2
    assert r.json()["status"] == "PERINGATAN"
    r = await a.post("/qc/hasil", json={"qc_material_id": l2, "nilai": "13.9"})  # z -2.2
    assert (r.json()["status"], r.json()["aturan_westgard"]) == ("DITOLAK", "R-4s antar level")


async def test_22s_antar_level_menolak_run(masuk, db):
    l1, l2 = await _dua_level(masuk, db)
    a = await masuk("ANALIS")
    await a.post("/qc/hasil", json={"qc_material_id": l1, "nilai": "11.1"})
    r = await a.post("/qc/hasil", json={"qc_material_id": l2, "nilai": "16.15"})  # z +2.3
    assert (r.json()["status"], r.json()["aturan_westgard"]) == ("DITOLAK", "2-2s antar level")


async def test_level_lain_yang_normal_tidak_mengubah_aturan(masuk, db):
    l1, l2 = await _dua_level(masuk, db)
    a = await masuk("ANALIS")
    await a.post("/qc/hasil", json={"qc_material_id": l1, "nilai": "10.1"})
    r = await a.post("/qc/hasil", json={"qc_material_id": l2, "nilai": "16.15"})
    assert (r.json()["status"], r.json()["aturan_westgard"]) == ("PERINGATAN", "1-2s")


async def test_qc_ditolak_menampilkan_hasil_pasien_sejak_qc_terakhir_lulus(masuk, db):
    from tests.conftest import buat_order_uji, isi
    from tests.test_qc import _material

    mid = await _material(masuk, db)
    a = await masuk("ANALIS")
    lama = await buat_order_uji(await masuk("SAMPLING"))
    await isi(a, lama["id"], {"HGB": "13.0"})  # sebelum QC lulus: tidak termasuk
    await db.execute(text("UPDATE hasil SET input_at = now() - interval '2 hours' WHERE order_id=:o"), {"o": lama["id"]})
    await db.commit()
    assert (await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "10.1"})).json()["status"] == "DITERIMA"
    baru = await buat_order_uji(await masuk("SAMPLING"), pasien={"no_rm": "RM-77", "nama": "Andi", "jk": "L",
                                                                   "tgl_lahir": "1990-01-01"})
    await isi(a, baru["id"], {"HGB": "12.4", "WBC": "5.1"})
    tolak = (await a.post("/qc/hasil", json={"qc_material_id": mid, "nilai": "11.7"})).json()
    assert tolak["status"] == "DITOLAK"
    r = await a.get(f"/qc/hasil/{tolak['id']}/hasil-pasien")
    assert r.status_code == 200, r.text
    assert [(x["no_lab"], x["kode"], x["nilai"]) for x in r.json()] == [(baru["no_lab"], "HGB", "12.4")]
