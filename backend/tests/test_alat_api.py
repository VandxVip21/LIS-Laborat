"""Menu Alat: status koneksi, log pesan, proses ulang, tandai selesai, saran mapping dari profil, layanan."""
from sqlalchemy import select, text

from lis.alat import contoh
from lis.alat.layanan import Layanan
from lis.alat.simulator import kirim_astm
from lis.core.db import SessionLocal
from lis.models import Alat
from tests.conftest import hasil_order
from tests.test_alat_alur import _alat, _kirim, _siap, jalankan  # noqa: F401 (fixture)


async def test_daftar_profil(masuk):
    a = await masuk("ANALIS")
    r = await a.get("/alat/profil")
    assert r.status_code == 200
    p = {x["kode"]: x for x in r.json()}
    assert {"sysmex-xn", "sysmex-xp", "mindray-bc", "mindray-bs", "erba-xl", "snibe-maglumi", "astm-umum",
            "hl7-umum"} <= set(p)
    assert p["sysmex-xn"]["protokol"] == "ASTM" and p["sysmex-xn"]["dua_arah"] is True
    assert p["mindray-bc"]["protokol"] == "HL7"


async def test_profil_tidak_dikenal_ditolak(masuk):
    admin = await masuk("ADMIN")
    r = await admin.post("/master/alat", json={"nama": "X", "protokol": "ASTM", "koneksi": "TCP_SERVER",
                                               "port": "5100", "profil": "ngawur"})
    assert r.status_code == 422
    aid = await _alat(admin)
    assert (await admin.put(f"/master/alat/{aid}", json={"profil": "ngawur"})).status_code == 422


async def test_saran_mapping_dari_profil(masuk):
    admin = await masuk("ADMIN")
    aid = await _alat(admin, peta=[])
    r = await admin.get(f"/alat/{aid}/saran-mapping")
    assert r.status_code == 200, r.text
    d = r.json()
    cocok = {m["kode_alat"]: m["test_kode"] for m in d["mapping"]}
    assert cocok == {"WBC": "WBC", "HGB": "HGB", "HCT": "HCT", "PLT": "PLT"}
    assert all(m["faktor"] == "1" for m in d["mapping"])
    assert "RBC" in d["tanpa_pemeriksaan"] and "NEUT%" in d["tanpa_pemeriksaan"]


async def test_log_pesan_proses_ulang_setelah_mapping_dilengkapi(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    aid = await _alat(admin, peta=[])  # mapping belum diisi
    k = await jalankan(aid)
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]))
    r = await a.get("/alat/pesan", params={"perlu_tindakan": True})
    assert r.status_code == 200
    [m] = r.json()
    assert m["alat_nama"] == "Sysmex XN-350" and m["barcode"] == bc["EDTA"] and "mapping" in m["error_msg"]
    assert "payload" not in m

    saran = (await admin.get(f"/alat/{aid}/saran-mapping")).json()["mapping"]
    assert (await admin.put(f"/master/alat/{aid}/mapping", json=saran)).status_code == 200
    r = await a.post(f"/alat/pesan/{m['id']}/proses-ulang")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["perlu_tindakan"] is False and d["payload"].startswith("H|")
    assert {x["test"] for x in d["rincian"][0]["tersimpan"]} == {"HGB", "WBC", "HCT", "PLT"}
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"
    assert (await a.get("/alat/pesan", params={"perlu_tindakan": True})).json() == []
    jejak = (await db.execute(text("SELECT aksi FROM audit_log WHERE aksi LIKE '%PESAN_ALAT%'"))).scalars().all()
    assert jejak == ["PROSES_ULANG_PESAN_ALAT"]


async def test_proses_ulang_pesan_keluar_ditolak(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_query(bc["EDTA"]), tunggu_balasan=True)
    keluar = [m for m in (await a.get("/alat/pesan")).json() if m["arah"] == "OUT"][0]
    r = await a.post(f"/alat/pesan/{keluar['id']}/proses-ulang")
    assert r.status_code == 409


async def test_tandai_selesai_wajib_catatan(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex("9999999999-01"))
    [m] = (await a.get("/alat/pesan", params={"perlu_tindakan": True})).json()
    assert (await a.post(f"/alat/pesan/{m['id']}/selesai", json={"catatan": " "})).status_code == 422
    r = await a.post(f"/alat/pesan/{m['id']}/selesai", json={"catatan": "Sampel QC, bukan pasien"})
    assert r.status_code == 200, r.text
    assert r.json()["ditangani_oleh_nama"] == "Pengguna ANALIS"
    assert (await a.get("/alat/pesan", params={"perlu_tindakan": True})).json() == []
    assert len((await a.get("/alat/pesan")).json()) == 1


async def test_detail_pesan_dan_filter(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]))
    await _kirim(k, contoh.astm_sysmex("9999999999-01"))
    semua = (await a.get("/alat/pesan")).json()
    assert [m["barcode"] for m in semua] == ["9999999999-01", bc["EDTA"]]  # terbaru dulu
    assert [m["barcode"] for m in (await a.get("/alat/pesan", params={"q": bc["EDTA"]})).json()] == [bc["EDTA"]]
    d = (await a.get(f"/alat/pesan/{semua[1]['id']}")).json()
    assert d["rincian"][0]["no_lab"] == o["no_lab"]


async def test_kasir_tidak_bisa_melihat_pesan_alat(masuk):
    assert (await (await masuk("KASIR")).get("/alat/pesan")).status_code == 403


async def test_status_alat_dan_peringatan(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk)
    aid = await _alat(admin)
    r = (await a.get("/alat/status")).json()
    [s] = r
    assert s["status_koneksi"] is None and s["layanan_hidup"] is False
    p = (await a.get("/hasil/peringatan")).json()
    assert p["layanan_alat_mati"] is True and p["pesan_alat_perlu_tindakan"] == 0

    k = await jalankan(aid)
    await _kirim(k, contoh.astm_sysmex("9999999999-01"))
    [s] = (await a.get("/alat/status")).json()
    assert s["status_koneksi"] == "MENUNGGU" and s["layanan_hidup"] is True
    assert s["pesan_terakhir"] is not None and s["perlu_tindakan"] == 1
    p = (await a.get("/hasil/peringatan")).json()
    assert p["layanan_alat_mati"] is False and p["pesan_alat_perlu_tindakan"] == 1


async def test_layanan_memuat_ulang_saat_setelan_alat_berubah(masuk):
    admin = await masuk("ADMIN")
    aid = await _alat(admin)
    lay = Layanan(host_dengar="127.0.0.1")
    try:
        await lay.sinkron()
        k1 = lay.konektor[aid]
        assert k1.status == "MENUNGGU"
        await kirim_astm("127.0.0.1", k1.port, contoh.astm_query("X"), tunggu_balasan=True)

        alat = (await admin.get(f"/master/alat/{aid}")).json()
        r = await admin.put(f"/master/alat/{aid}", json={**alat, "nama": "Sysmex XN-350 (lantai 2)"})
        assert r.status_code == 200, r.text
        await lay.sinkron()
        assert lay.konektor[aid] is not k1 and lay.konektor[aid].cfg.nama == "Sysmex XN-350 (lantai 2)"

        await admin.put(f"/master/alat/{aid}", json={**alat, "aktif": False})
        await lay.sinkron()
        assert aid not in lay.konektor
        async with SessionLocal() as s:
            assert (await s.execute(select(Alat.status_koneksi).where(Alat.id == aid))).scalar() == "MATI"
    finally:
        await lay.berhenti()


async def test_layanan_port_bentrok_dicatat_galat(masuk):
    import socket

    admin = await masuk("ADMIN")
    sibuk = socket.socket()
    sibuk.bind(("127.0.0.1", 0))
    sibuk.listen()
    aid = await _alat(admin, port=str(sibuk.getsockname()[1]))
    lay = Layanan(host_dengar="127.0.0.1")
    try:
        await lay.sinkron()
        assert aid not in lay.konektor
        async with SessionLocal() as s:
            a = await s.get(Alat, aid)
            assert a.status_koneksi == "GALAT" and "port" in a.status_ket.lower()
    finally:
        sibuk.close()
        await lay.berhenti()
