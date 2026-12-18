"""Uji ujung ke ujung middleware alat: simulator alat -> TCP -> LIS -> tabel hasil.
Port dan perluasan dari test/e2e.test.js (patokan perilaku service Node)."""
import asyncio

import pytest
from sqlalchemy import select, text

from lis.alat import contoh
from lis.alat.konektor import KonfigAlat, Konektor
from lis.alat.simulator import kirim_astm, kirim_hl7
from lis.core.db import SessionLocal
from lis.models import Alat
from tests.conftest import buat_order_uji, hasil_order, id_tes, isi, terima_tabung

PETA_SYSMEX = [("WBC", "WBC"), ("HGB", "HGB"), ("HCT", "HCT"), ("PLT", "PLT")]


async def _alat(admin, nama="Sysmex XN-350", protokol="ASTM", profil="sysmex-xn", peta=PETA_SYSMEX,
                bidirectional=True, faktor=None, koneksi="TCP_SERVER", host=None, port="0") -> int:
    r = await admin.post("/master/alat", json={"nama": nama, "protokol": protokol, "koneksi": koneksi, "host": host,
                                               "port": port, "bidirectional": bidirectional, "profil": profil})
    assert r.status_code == 201, r.text
    aid = r.json()["id"]
    ids = dict(zip([k for _, k in peta], await id_tes(admin, *[k for _, k in peta])))
    r = await admin.put(f"/master/alat/{aid}/mapping", json=[
        {"kode_alat": ka, "test_id": ids[k], "faktor": str((faktor or {}).get(ka, 1))} for ka, k in peta])
    assert r.status_code == 200, r.text
    return aid


@pytest.fixture
async def jalankan():
    """jalankan(alat_id) -> Konektor yang sudah mendengarkan di port acak."""
    aktif: list[Konektor] = []

    async def _jalan(alat_id: int) -> Konektor:
        async with SessionLocal() as s:
            k = Konektor(KonfigAlat.dari(await s.get(Alat, alat_id)))
        await k.mulai()
        aktif.append(k)
        return k

    yield _jalan
    for k in aktif:
        await k.berhenti()


async def _siap(masuk, kode=("DL", "GDS"), terima=True):
    admin = await masuk("ADMIN")
    o = await buat_order_uji(await masuk("SAMPLING"), kode)
    bc = {s["tipe_kode"]: s["barcode"] for s in o["spesimen"]}
    a = await masuk("ANALIS")
    if terima:
        await terima_tabung(a, o["id"])
    return admin, a, o, bc


async def _pesan(db, alat_id=None) -> list[dict]:
    q = "SELECT * FROM instrument_message" + (" WHERE alat_id=:a" if alat_id else "") + " ORDER BY id"
    return [dict(r._mapping) for r in await db.execute(text(q), {"a": alat_id})]


async def _kirim(k: Konektor, teks: str, **kw):
    r = await kirim_astm("127.0.0.1", k.port, teks, **kw)
    await k.tunggu_diam()
    return r


async def test_host_query_mengirim_kode_tes_yang_dipesan(masuk, jalankan, db):
    admin, _, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    balas = await _kirim(k, contoh.astm_query(bc["EDTA"]), tunggu_balasan=True)
    o_rec = [x for x in balas.split("\r") if x.startswith("O|")][0].split("|")
    assert o_rec[2] == f"^^{bc['EDTA']}^B"  # Sysmex: field spesimen query disalin apa adanya
    assert o_rec[4].split("\\") == ["^^^^HGB^1", "^^^^WBC^1", "^^^^HCT^1", "^^^^PLT^1"]
    assert "Siti Aminah" in balas and "GLU" not in balas
    arah = [m["arah"] for m in await _pesan(db)]
    assert arah == ["IN", "OUT"]


async def test_host_query_barcode_tidak_dikenal_dijawab_tanpa_tes(masuk, jalankan):
    admin, *_ = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    balas = await _kirim(k, contoh.astm_query("9999999999-01"), tunggu_balasan=True)
    o_rec = [x for x in balas.split("\r") if x.startswith("O|")][0].split("|")
    assert o_rec[4] == "" and o_rec[25] == "Y"


async def test_hasil_astm_tersimpan_dengan_flag_lis(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]))
    h = await hasil_order(a, o["id"])
    assert (h["HGB"]["nilai"], h["HGB"]["flag"]) == ("12.4", "N")
    assert (h["WBC"]["nilai"], h["WBC"]["flag"]) == ("3.10", "L")
    assert (h["HCT"]["nilai"], h["HCT"]["flag"]) == ("44.8", "H")
    assert (h["PLT"]["nilai"], h["PLT"]["flag"]) == ("18", "LL")  # kritis dari rujukan LIS, bukan flag alat 'L'
    for kode in ("HGB", "WBC", "HCT", "PLT"):
        assert h[kode]["status"] == "DRAFT" and h[kode]["sumber"] == "ALAT"
        assert h[kode]["input_by_nama"] == "Interface alat (sistem)"
        assert h[kode]["rujukan_teks"]
    assert h["GDS"]["status"] == "KOSONG"
    assert (await db.execute(text("SELECT status FROM lab_order WHERE id=:o"), {"o": o["id"]})).scalar() == "PROSES"
    [m] = await _pesan(db)
    assert m["status_parse"] == "OK" and m["barcode"] == bc["EDTA"] and m["perlu_tindakan"] is False
    [sp] = m["rincian"]
    assert {x["test"] for x in sp["tersimpan"]} == {"HGB", "WBC", "HCT", "PLT"}
    assert {"kode": "RBC", "alasan": "kode alat belum dipetakan", "tindakan": False} in sp["dilewati"]


async def test_hasil_hl7_dibalas_ack_setelah_tersimpan(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin, "Mindray BS-240", "HL7", "mindray-bs", [("GLU", "GDS")], False))
    ack = await kirim_hl7("127.0.0.1", k.port, contoh.hl7_mindray_bs(bc["SERUM"]))
    assert "MSA|AA|" in ack
    h = await hasil_order(a, o["id"])
    assert (h["GDS"]["nilai"], h["GDS"]["flag"], h["GDS"]["sumber"]) == ("118", "N", "ALAT")


async def test_mindray_bc_loinc_dan_baris_non_hasil_diabaikan_tanpa_peringatan(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin, "Mindray BC-5380", "HL7", "mindray-bc", PETA_SYSMEX, False))
    assert "MSA|AA|" in await kirim_hl7("127.0.0.1", k.port, contoh.hl7_mindray_bc(bc["EDTA"]))
    h = await hasil_order(a, o["id"])
    assert [h[x]["nilai"] for x in ("WBC", "HGB", "HCT", "PLT")] == ["3.10", "12.4", "44.8", "18"]
    [m] = await _pesan(db)
    assert m["perlu_tindakan"] is False
    assert m["rincian"][0]["dilewati"] == [] and m["rincian"][0]["diabaikan"] == 4  # 2 IS, umur, garis histogram (ED dibuang parser)


async def test_kirim_ulang_nilai_beda_tercatat_di_riwayat(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]).replace("|18|", "|22|"))
    rows = (await db.execute(text(
        "SELECT r.nilai_lama, r.nilai_baru, r.alasan FROM hasil_riwayat r JOIN hasil h ON h.id=r.hasil_id "
        "WHERE h.order_id=:o"), {"o": o["id"]})).all()
    assert [tuple(r) for r in rows] == [("18", "22", "Hasil ulang dari alat Sysmex XN-350")]
    assert (await hasil_order(a, o["id"]))["PLT"]["flag"] == "L"  # 22 di atas batas kritis 20: flag dihitung ulang


async def test_hasil_terverifikasi_tidak_ditimpa_dan_perlu_tindakan(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]))
    await db.execute(text("UPDATE hasil SET status='VERIFIKASI' WHERE order_id=:o"), {"o": o["id"]})
    await db.commit()
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]).replace("|12.4|", "|9.9|"))
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"
    m = (await _pesan(db))[-1]
    assert m["perlu_tindakan"] is True
    alasan = {x["kode"]: x for x in m["rincian"][0]["dilewati"]}
    assert alasan["HGB"]["tindakan"] is True and "9.9" in alasan["HGB"]["alasan"]
    assert alasan["WBC"]["tindakan"] is False  # nilai sama, tidak perlu ditindaklanjuti


async def test_barcode_tidak_dikenal(masuk, jalankan, db):
    admin, *_ = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex("9999999999-01"))
    [m] = await _pesan(db)
    assert m["status_parse"] == "TIDAK_DIKENAL" and m["perlu_tindakan"] is True


async def test_faktor_konversi_satuan(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin, faktor={"HGB": "0.1"}))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]).replace("|12.4|g/dL|", "|124|g/L|"))
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"


async def test_nilai_mustahil_tidak_disimpan(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]).replace("|12.4|", "|250|"))
    h = await hasil_order(a, o["id"])
    assert h["HGB"]["nilai"] is None and h["WBC"]["nilai"] == "3.10"
    m = (await _pesan(db))[-1]
    assert m["perlu_tindakan"] is True
    assert any(x["kode"] == "HGB" and "batas" in x["alasan"] for x in m["rincian"][0]["dilewati"])


async def test_nilai_bukan_angka_tidak_disimpan(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]).replace("|12.4|", "|----|"))
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] is None
    assert (await _pesan(db))[-1]["perlu_tindakan"] is True


async def test_dua_nilai_berbeda_untuk_parameter_sama_tidak_disimpan(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    teks = contoh.astm_sysmex(bc["EDTA"]).replace("L|1|N", "R|6|^^^^HGB^1|13.9|g/dL||N\rL|1|N")
    await _kirim(k, teks)
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] is None
    m = (await _pesan(db))[-1]
    assert m["perlu_tindakan"] is True and any("dua nilai" in x["alasan"] for x in m["rincian"][0]["dilewati"])


async def test_barcode_tabung_lain_ditolak(masuk, jalankan, db):
    """Barcode tabung serum (-02) dibaca di alat hematologi: hasil darah lengkap tidak boleh masuk ke order."""
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["SERUM"]))
    assert all(x["nilai"] is None for x in (await hasil_order(a, o["id"])).values())
    m = (await _pesan(db))[-1]
    assert m["perlu_tindakan"] is True
    assert any("tabung" in x["alasan"] for x in m["rincian"][0]["dilewati"])


async def test_order_batal_tidak_diisi(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    r = await admin.post(f"/order/{o['id']}/batal", json={"alasan": "salah pasien"})
    assert r.status_code == 200, r.text
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]))
    assert all(x["nilai"] is None for x in (await hasil_order(a, o["id"])).values())
    assert (await _pesan(db))[-1]["perlu_tindakan"] is True


async def test_hasil_alat_diubah_analis_wajib_alasan_dan_bisa_diverifikasi_analis(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk, ("DL",))
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]).replace("|18|", "|180|"))
    r = await isi(a, o["id"], {"HGB": "12.5"})
    assert r.status_code == 409 and r.json()["kode"] == "ALASAN_WAJIB"
    h = await hasil_order(a, o["id"])
    r = await a.post("/hasil/verifikasi", json={"hasil_ids": [x["id"] for x in h.values()]})
    assert r.status_code == 200, r.text  # penginput = user sistem, jadi analis boleh memverifikasi


async def test_mode_mentah_tanpa_framing(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    _, tulis = await asyncio.open_connection("127.0.0.1", k.port)
    tulis.write(contoh.astm_sysmex(bc["EDTA"]).replace("\r", "\r\n").encode("latin1"))
    await tulis.drain()
    for _ in range(100):
        await asyncio.sleep(0.02)
        if (await hasil_order(a, o["id"]))["HGB"]["nilai"]:
            break
    tulis.close()
    await k.tunggu_diam()
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"


async def test_folder_hasil_diproses_lalu_dipindah(masuk, jalankan, tmp_path):
    tmp_path = tmp_path / ("folder-hasil-alat-di-server-" * 3)  # path panjang seperti share jaringan
    tmp_path.mkdir()
    admin, a, o, bc = await _siap(masuk)
    aid = await _alat(admin, koneksi="FOLDER", host=str(tmp_path), port=None, bidirectional=False)
    (tmp_path / "hasil1.astm").write_text(contoh.astm_sysmex(bc["EDTA"]), encoding="latin1")
    k = await jalankan(aid)
    for _ in range(100):
        await asyncio.sleep(0.05)
        if list((tmp_path / "terproses").glob("*hasil1.astm")):
            break
    await k.tunggu_diam()
    assert list((tmp_path / "terproses").glob("*hasil1.astm"))
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"


async def test_serial_lewat_pty(masuk, jalankan):
    """Port serial disimulasikan dengan pseudo-terminal: alat menulis ke sisi master, LIS membaca sisi slave."""
    import os
    import tty

    admin, a, o, bc = await _siap(masuk)
    master, slave = os.openpty()
    tty.setraw(slave)
    aid = await _alat(admin, koneksi="SERIAL", port=f"{os.ttyname(slave)}@9600", bidirectional=False)
    k = await jalankan(aid)
    for _ in range(50):  # pyserial mengosongkan buffer saat port dibuka; alat sungguhan mengulang ENQ
        if k.status == "TERHUBUNG":
            break
        await asyncio.sleep(0.05)
    from lis.alat.astm import AstmLink

    loop = asyncio.get_running_loop()
    alat = AstmLink(lambda b: os.write(master, b), timeout=3)
    loop.add_reader(master, lambda: alat.feed(os.read(master, 1024)))
    try:
        await alat.kirim(contoh.astm_sysmex(bc["EDTA"]))
        await asyncio.sleep(0.1)
        await k.tunggu_diam()
    finally:
        loop.remove_reader(master)
        os.close(master)
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"


async def test_status_koneksi_tercatat(masuk, jalankan, db):
    admin, *_ = await _siap(masuk)
    aid = await _alat(admin)
    k = await jalankan(aid)
    await k.tulis_status()
    st = (await db.execute(select(Alat.status_koneksi, Alat.status_ket).where(Alat.id == aid))).one()
    assert st.status_koneksi == "MENUNGGU" and str(k.port) in st.status_ket


DL = ("HGB", "WBC", "HCT", "PLT")


async def test_barcode_tabung_tidak_terdaftar_tidak_mengisi_hasil(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(f"{o['no_lab']}-09"))
    h = await hasil_order(a, o["id"])
    assert [h[x]["status"] for x in DL] == ["KOSONG"] * 4
    [m] = await _pesan(db)
    assert m["status_parse"] == "TIDAK_DIKENAL" and m["perlu_tindakan"] is True


async def test_host_query_barcode_tabung_tidak_terdaftar_tanpa_tes(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk)
    k = await jalankan(await _alat(admin))
    balas = await _kirim(k, contoh.astm_query(f"{o['no_lab']}-09"), tunggu_balasan=True)
    o_rec = [x for x in balas.split("\r") if x.startswith("O|")][0].split("|")
    assert o_rec[4] == ""


async def test_tabung_belum_diterima_lab_tidak_mengisi_hasil(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk, terima=False)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]))
    h = await hasil_order(a, o["id"])
    assert [h[x]["status"] for x in DL] == ["KOSONG"] * 4
    [m] = await _pesan(db)
    assert m["perlu_tindakan"] is True
    alasan = [x["alasan"] for x in m["rincian"][0]["dilewati"] if x["tindakan"]]
    assert any("belum diterima" in x for x in alasan), alasan
    assert (await db.execute(text("SELECT status FROM lab_order WHERE id=:o"), {"o": o["id"]})).scalar() == "ORDER"


async def test_hasil_tabung_belum_diterima_masuk_setelah_diterima_dan_diproses_ulang(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk, terima=False)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(bc["EDTA"]))
    [m] = await _pesan(db)
    await terima_tabung(a, o["id"])
    r = await a.post(f"/alat/pesan/{m['id']}/proses-ulang")
    assert r.status_code == 200, r.text
    assert (await hasil_order(a, o["id"]))["HGB"]["nilai"] == "12.4"


async def test_no_lab_saja_dengan_tabung_belum_diterima_tidak_mengisi_hasil(masuk, jalankan, db):
    admin, a, o, bc = await _siap(masuk, terima=False)
    k = await jalankan(await _alat(admin))
    await _kirim(k, contoh.astm_sysmex(o["no_lab"]))
    h = await hasil_order(a, o["id"])
    assert [h[x]["status"] for x in DL] == ["KOSONG"] * 4
    [m] = await _pesan(db)
    assert m["perlu_tindakan"] is True


async def test_host_query_tabung_belum_diterima_tanpa_tes(masuk, jalankan):
    admin, a, o, bc = await _siap(masuk, terima=False)
    k = await jalankan(await _alat(admin))
    balas = await _kirim(k, contoh.astm_query(bc["EDTA"]), tunggu_balasan=True)
    o_rec = [x for x in balas.split("\r") if x.startswith("O|")][0].split("|")
    assert o_rec[4] == ""
