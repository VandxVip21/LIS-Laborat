"""Inventory ujung ke ujung: alat -> hasil -> potong stok otomatis, tabung, QC, penerimaan, opname, laporan, peran.
Kriteria selesai docs/12-inventory.md."""
import re
from datetime import date, timedelta

from sqlalchemy import select, text

from lis.alat import contoh
from lis.alat.simulator import kirim_hl7
from lis.core.db import SessionLocal
from lis.models import InvBarang, InvBatch, InvLokasi
from lis.seed import seed_inventory_contoh
from tests.conftest import buat_order_uji, hasil_order, id_tes, isi
from tests import test_alat_alur as _alur

_alat, _kirim = _alur._alat, _alur._kirim
jalankan = _alur.jalankan  # fixture dipakai lewat nama parameter

HARI = date.today()


async def _siap(masuk):
    """Dua alat contoh (nama sama dengan seed) + data inventory contoh."""
    admin = await masuk("ADMIN")
    sysmex = await _alat(admin)
    mindray = await _alat(admin, "Mindray BS-240", "HL7", "mindray-bs", [("GLU", "GDS")], False)
    async with SessionLocal() as s:
        await seed_inventory_contoh(s)
        await s.commit()
    return admin, sysmex, mindray


async def _order_diterima(masuk, kode=("DL", "GDS")):
    o = await buat_order_uji(await masuk("SAMPLING"), kode)
    bc = {s["tipe_kode"]: s["barcode"] for s in o["spesimen"]}
    a = await masuk("ANALIS")
    for b in bc.values():
        assert (await a.post("/spesimen/terima", json={"barcode": b})).status_code == 200
    return o, bc, a


async def _pakai(db, kode: str) -> list[tuple[str, float]]:
    """Mutasi keluar satu barang (tanpa stok awal), urut waktu."""
    rows = await db.execute(text(
        "SELECT m.jenis, m.qty FROM inv_mutasi m JOIN inv_barang b ON b.id = m.barang_id "
        "WHERE b.kode = :k AND m.jenis <> 'MASUK' ORDER BY m.id"), {"k": kode})
    return [(j, float(q)) for j, q in rows]


async def _barang_id(db, kode: str) -> int:
    return (await db.execute(select(InvBarang.id).where(InvBarang.kode == kode))).scalar_one()


async def _lokasi_id(db, kode: str) -> int:
    return (await db.execute(select(InvLokasi.id).where(InvLokasi.kode == kode))).scalar_one()


def _waktu_baru(pesan: str, waktu: str) -> str:
    """Pesan run berikutnya: waktu pemeriksaan di semua record R diganti."""
    return re.sub(r"(R\|[^\r]*\|)(\d{14})\r", lambda m: m.group(1) + waktu + "\r", pesan)


async def test_kriteria_dl_gds_dari_alat_dan_tabung(masuk, jalankan, db):
    _, sysmex, mindray = await _siap(masuk)
    o, bc, a = await _order_diterima(masuk)
    # Tabung: satu EDTA dan satu serum, dipotong saat diterima.
    assert await _pakai(db, "BMHP-EDTA3") == [("PAKAI_PASIEN", -1.0)]
    assert await _pakai(db, "BMHP-SER5") == [("PAKAI_PASIEN", -1.0)]
    kx, km = await jalankan(sysmex), await jalankan(mindray)
    await _kirim(kx, contoh.astm_sysmex(bc["EDTA"]))
    assert "MSA|AA|" in await kirim_hl7("127.0.0.1", km.port, contoh.hl7_mindray_bs(bc["SERUM"]))
    h = await hasil_order(a, o["id"])
    assert {k: h[k]["status"] for k in ("HGB", "WBC", "HCT", "PLT", "GDS")} == dict.fromkeys(
        ("HGB", "WBC", "HCT", "PLT", "GDS"), "DRAFT")
    # 4 parameter DL dari satu sampel: diluent dan lyse sekali saja; glukosa 1 tes.
    assert await _pakai(db, "HEM-DIL") == [("PAKAI_PASIEN", -28.0)]
    assert await _pakai(db, "HEM-LYS") == [("PAKAI_PASIEN", -1.0)]
    assert await _pakai(db, "KK-GLU") == [("PAKAI_PASIEN", -1.0)]
    assert await _pakai(db, "KK-CHOL") == []
    # Semuanya tampil di kartu stok.
    kartu = (await a.get("/inventory/mutasi", params={"barang_id": await _barang_id(db, "HEM-DIL")})).json()
    assert (kartu[0]["jenis"], float(kartu[0]["qty"]), kartu[0]["ref_tabel"]) == ("PAKAI_PASIEN", -28.0, "spesimen")
    assert float(kartu[0]["saldo"]) == 20000 - 28


async def test_kirim_ulang_tidak_memotong_lagi_run_ulang_memotong_pakai_rerun(masuk, jalankan, db):
    _, sysmex, _ = await _siap(masuk)
    o, bc, a = await _order_diterima(masuk, ("DL",))
    k = await jalankan(sysmex)
    pesan = contoh.astm_sysmex(bc["EDTA"])
    await _kirim(k, pesan)
    await _kirim(k, pesan)  # pesan yang sama dikirim ulang alat (mis. koneksi putus sebelum ACK)
    assert await _pakai(db, "HEM-DIL") == [("PAKAI_PASIEN", -28.0)]
    await _kirim(k, _waktu_baru(pesan, "20991231235959").replace("|18|", "|21|"))  # run ulang nyata
    assert await _pakai(db, "HEM-DIL") == [("PAKAI_PASIEN", -28.0), ("PAKAI_RERUN", -28.0)]
    assert await _pakai(db, "HEM-LYS") == [("PAKAI_PASIEN", -1.0), ("PAKAI_RERUN", -1.0)]
    assert (await hasil_order(a, o["id"]))["PLT"]["nilai"] == "21"
    await _kirim(k, _waktu_baru(pesan, "20991231235959").replace("|18|", "|21|"))  # run ulang itu dikirim ulang
    assert len(await _pakai(db, "HEM-DIL")) == 2


async def test_per_panel_sekali_per_order_walau_banyak_parameter(masuk, db):
    admin, *_ = await _siap(masuk)
    k = await masuk("KOORDINATOR")
    kat = {x["kode"]: x["id"] for x in (await k.get("/inventory/master/kategori")).json()}
    r = await k.post("/inventory/master/barang", json={
        "kode": "BMHP-SLIDE", "nama": "Kaca objek", "kategori_id": kat["BMHP"], "satuan_beli": "box",
        "satuan_pakai": "pcs", "isi_per_satuan_beli": "72", "perlu_lot": False})
    assert r.status_code == 201, r.text
    slide = r.json()["id"]
    [dl] = await id_tes(admin, "DL")
    r = await k.post("/inventory/master/aturan-pakai", json={"barang_id": slide, "test_id": dl, "basis": "PER_PANEL",
                                                             "qty_per_basis": "1"})
    assert r.status_code == 201, r.text
    async with SessionLocal() as s:
        from lis.services.inventory import stok
        await stok.tambah(s, barang_id=slide, lokasi_id=await _lokasi_id(s, "RNG"), no_lot="-", tgl_expired=None,
                          qty=10, jenis="MASUK")
        await s.commit()
    o, _, a = await _order_diterima(masuk, ("DL",))
    r = await isi(a, o["id"], {"HGB": "12.1", "WBC": "7.2", "HCT": "38", "PLT": "250"})
    assert r.status_code == 200, r.text
    r = await isi(a, o["id"], {"HGB": "12.3"})  # koreksi DRAFT: bukan pemakaian baru
    assert r.status_code == 200, r.text
    assert await _pakai(db, "BMHP-SLIDE") == [("PAKAI_PASIEN", -1.0)]
    assert await _pakai(db, "HEM-DIL") == []  # input manual tanpa alat: aturan PER_SAMPEL_ALAT tidak berlaku
    sim = (await a.post("/inventory/aturan/simulasi", json={"test_ids": [dl]})).json()
    hasil = {x["kode"]: (float(x["qty"]), x["dasar"]) for x in sim}
    assert hasil["BMHP-SLIDE"] == (1.0, "1 panel")
    assert hasil["HEM-DIL"] == (28.0, "1 sampel di alat") and hasil["BMHP-EDTA3"] == (1.0, "1 tabung")


async def test_stok_habis_hasil_tetap_tersimpan_jadi_tertunda_lalu_diselesaikan_penerimaan(masuk, jalankan, db):
    _, _, mindray = await _siap(masuk)
    glu = await _barang_id(db, "KK-GLU")
    await db.execute(text("UPDATE inv_batch SET qty = 0, status = 'HABIS' WHERE barang_id = :b"), {"b": glu})
    await db.commit()
    o, bc, a = await _order_diterima(masuk, ("GDS",))
    k = await jalankan(mindray)
    assert "MSA|AA|" in await kirim_hl7("127.0.0.1", k.port, contoh.hl7_mindray_bs(bc["SERUM"]))
    assert (await hasil_order(a, o["id"]))["GDS"]["nilai"] == "118"  # hasil tidak pernah tertahan stok
    [t] = (await a.get("/inventory/tertunda")).json()
    assert (t["barang"], float(t["qty"]), t["jenis"]) == ("Reagen glukosa GOD-PAP 4x100 ml", 1.0, "PAKAI_PASIEN")
    assert (await a.get("/inventory/dashboard")).json()["pemakaian_tertunda"][0]["id"] == t["id"]
    # Logistik menerima kit baru: pemakaian tertunda dipotong dari stok yang masuk.
    g = await masuk("LOGISTIK")
    dist = next(x["id"] for x in (await g.get("/inventory/master/supplier")).json() if x["jenis"] == "DISTRIBUTOR")
    r = await g.post("/inventory/penerimaan", json={
        "supplier_id": dist, "tgl_terima": str(HARI), "suhu_saat_terima": "5", "no_faktur": "F-001", "item": [
            {"barang_id": glu, "no_lot": "GL2701", "tgl_expired": str(HARI + timedelta(days=200)), "qty_beli": "1",
             "harga_satuan_beli": "1200000", "coa_ada": True, "lokasi_id": await _lokasi_id(db, "KLK1")}]})
    assert r.status_code == 201, r.text
    assert r.json()["item"][0]["hasil_cek"] == "DITERIMA"
    r = await g.post(f"/inventory/penerimaan/{r.json()['id']}/selesai")
    assert r.status_code == 200, r.text
    assert (await a.get("/inventory/tertunda")).json() == []
    assert await _pakai(db, "KK-GLU") == [("PAKAI_PASIEN", -1.0)]
    stok = (await db.execute(select(InvBatch.qty).where(InvBatch.no_lot == "GL2701"))).scalar_one()
    assert stok == 399


async def test_penerimaan_gagal_cek_otomatis_karantina_dan_tidak_terpakai(masuk, db):
    await _siap(masuk)
    g = await masuk("LOGISTIK")
    glu, klk = await _barang_id(db, "KK-GLU"), await _lokasi_id(db, "KLK1")
    sup = (await g.get("/inventory/master/supplier")).json()[0]["id"]
    item = {"barang_id": glu, "no_lot": "GL-PANAS", "tgl_expired": str(HARI + timedelta(days=200)), "qty_beli": "1",
            "coa_ada": True, "lokasi_id": klk}
    r = await g.post("/inventory/penerimaan", json={"supplier_id": sup, "tgl_terima": str(HARI),
                                                    "suhu_saat_terima": "15", "item": [item]})
    assert r.status_code == 201, r.text
    d = r.json()["item"][0]
    assert d["hasil_cek"] == "KARANTINA" and "suhu terima 15" in d["alasan"]
    r = await g.post("/inventory/penerimaan", json={"supplier_id": sup, "tgl_terima": str(HARI),
                                                    "suhu_saat_terima": "5", "item": [{**item, "no_lot": None}]})
    assert r.status_code == 422 and r.json()["kode"] == "LOT_WAJIB"
    r = await g.post("/inventory/penerimaan", json={"supplier_id": sup, "tgl_terima": str(HARI),
                                                    "suhu_saat_terima": "5",
                                                    "item": [{**item, "no_lot": "GL-NOCOA", "coa_ada": False}]})
    assert r.json()["item"][0]["hasil_cek"] == "KARANTINA" and "COA" in r.json()["item"][0]["alasan"]
    pid = (await g.get("/inventory/penerimaan")).json()[-1]["id"]
    assert (await g.post(f"/inventory/penerimaan/{pid}/selesai")).status_code == 200
    b = (await db.execute(select(InvBatch).where(InvBatch.no_lot == "GL-PANAS"))).scalar_one()
    assert (b.status, b.qty) == ("KARANTINA", 400)
    # Hanya koordinator yang boleh melepas karantina.
    assert (await g.post(f"/inventory/batch/{b.id}/lepas-karantina", json={"alasan": "uji"})).status_code == 403
    k = await masuk("KOORDINATOR")
    r = await k.post(f"/inventory/batch/{b.id}/lepas-karantina", json={"alasan": "Suhu dicek ulang sesuai COA"})
    assert r.status_code == 200 and r.json()["status"] == "TERSEDIA"


async def test_qc_memotong_material_kontrol(masuk, db):
    admin, sysmex, _ = await _siap(masuk)
    [hgb] = await id_tes(admin, "HGB")
    r = await admin.post("/qc/material", json={"alat_id": sysmex, "test_id": hgb, "nama_kontrol": "Kontrol hema",
                                               "no_lot": "QC2611", "level": "L1", "target_mean": "10",
                                               "target_sd": "0.5"})
    assert r.status_code == 201, r.text
    a = await masuk("ANALIS")
    assert (await a.post("/qc/hasil", json={"qc_material_id": r.json()["id"], "nilai": "10.1"})).status_code == 201
    assert await _pakai(db, "HEM-KTRL") == [("PAKAI_QC", -1.0)]


async def test_opname_disetujui_menjadi_mutasi_penyesuaian(masuk, db):
    await _siap(masuk)
    a, k = await masuk("ANALIS"), await masuk("KOORDINATOR")
    rng = await _lokasi_id(db, "RNG")
    r = await a.post("/inventory/opname", json={"periode": f"{HARI:%Y-%m}", "lokasi_id": rng})
    assert r.status_code == 201, r.text
    op = r.json()
    isian = [{"detail_id": x["id"], "qty_fisik": x["qty_sistem"]} for x in op["item"]]
    edta = next(i for i, x in enumerate(op["item"]) if x["barang"] == "Tabung EDTA 3 ml")
    isian[edta] = {"detail_id": op["item"][edta]["id"], "qty_fisik": "250"}
    r = await a.put(f"/inventory/opname/{op['id']}", params={"ajukan": True}, json=isian)
    assert r.status_code == 409 and r.json()["kode"] == "ALASAN_SELISIH"
    isian[edta]["alasan"] = "10 tabung pecah saat dipindah, tidak dicatat"
    r = await a.put(f"/inventory/opname/{op['id']}", params={"ajukan": True}, json=isian)
    assert r.status_code == 200 and r.json()["status"] == "DIHITUNG", r.text
    assert (await a.post(f"/inventory/opname/{op['id']}/setujui")).status_code == 403
    r = await k.post(f"/inventory/opname/{op['id']}/setujui")
    assert r.status_code == 200 and r.json()["status"] == "DISETUJUI", r.text
    assert await _pakai(db, "BMHP-EDTA3") == [("PENYESUAIAN", -10.0)]
    assert (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='OPNAME_DISETUJUI'"))).scalar() == 1


async def test_buka_vial_menghitung_kedaluwarsa_setelah_dibuka(masuk, db):
    await _siap(masuk)
    a = await masuk("ANALIS")
    kode = (await db.execute(select(InvBatch.kode).where(InvBatch.no_lot == "LY2610"))).scalar_one()
    r = await a.post("/inventory/buka", json={"batch": kode})
    assert r.status_code == 201, r.text
    # LYS: stabil 60 hari setelah buka, tetapi ED lot 25 hari lagi -> ikut ED lot.
    assert r.json()["tgl_kadaluarsa_buka"] == str(HARI + timedelta(days=25))
    assert (await a.post(f"/inventory/buka/{r.json()['id']}/label")).json()["label_dicetak"] is True


async def test_dashboard_peringatan_dan_laporan(masuk, db):
    await _siap(masuk)
    k = await masuk("KOORDINATOR")
    d = (await k.get("/inventory/dashboard")).json()
    assert {"KK-CHOL", "BMHP-SER5"} <= {x["kode"] for x in d["stok_menipis"]}
    assert "LY2610" in {x["no_lot"] for x in d["akan_kedaluwarsa"]}
    assert len(d["suhu_belum_diisi"]) == 6  # 3 lokasi x sesi pagi dan sore
    r = await k.post("/inventory/suhu", json={"lokasi_id": await _lokasi_id(db, "KLK1"), "tanggal": str(HARI),
                                              "sesi": "PAGI", "suhu": "9.5"})
    assert r.status_code == 409 and r.json()["kode"] == "TINDAKAN_WAJIB"  # di luar rentang tanpa tindakan
    r = await k.post("/inventory/suhu", json={"lokasi_id": await _lokasi_id(db, "KLK1"), "tanggal": str(HARI),
                                              "sesi": "PAGI", "suhu": "9.5", "tindakan": "Pintu kulkas ditutup rapat"})
    assert r.status_code == 201 and r.json()["di_luar_rentang"] is True
    assert (await k.get("/inventory/peringatan")).json()["suhu_belum_diisi"] == 5
    rekap = (await k.get("/inventory/suhu/rekap", params={"lokasi_id": await _lokasi_id(db, "KLK1"),
                                                          "bulan": f"{HARI:%Y-%m}"})).json()
    assert (rekap["terisi"], rekap["di_luar_rentang"]) == (1, 1)
    r = await k.get("/inventory/laporan/nilai-persediaan", params={"format": "xlsx"})
    assert r.status_code == 200 and r.content[:2] == b"PK"
    assert "spreadsheetml" in r.headers["content-type"]
    r = await k.get("/inventory/laporan/kartu-stok", params={"barang_id": await _barang_id(db, "HEM-DIL")})
    assert r.status_code == 200 and r.json()["baris"], r.text


async def test_pemusnahan_berita_acara(masuk, db):
    await _siap(masuk)
    k = await masuk("KOORDINATOR")
    b = (await db.execute(select(InvBatch).where(InvBatch.no_lot == "QC2611"))).scalar_one()
    r = await k.post("/inventory/pemusnahan", json={"tgl": str(HARI), "saksi": "Analis A, Analis B",
                                                    "metode": "Diserahkan ke pengelola limbah B3",
                                                    "item": [{"batch_id": b.id, "qty": "5", "alasan": "Vial rusak"}]})
    assert r.status_code == 201, r.text
    ba = r.json()
    assert ba["no_berita_acara"].startswith("BA-") and float(ba["item"][0]["qty"]) == 5
    assert (await k.get(f"/inventory/pemusnahan/{ba['id']}")).json()["saksi"] == "Analis A, Analis B"
    assert await _pakai(db, "HEM-KTRL") == [("RUSAK", -5.0)]
    await db.refresh(b)
    assert (b.qty, b.status) == (0, "DIMUSNAHKAN")


async def test_hak_akses_peran_inventory(masuk):
    await _siap(masuk)
    g, a, k = await masuk("LOGISTIK"), await masuk("ANALIS"), await masuk("KOORDINATOR")
    assert (await g.get("/inventory/stok")).status_code == 200
    assert (await g.get("/hasil/peringatan")).status_code == 403  # logistik tidak melihat menu klinis
    assert (await g.post("/inventory/pakai", json={"jenis": "RUSAK", "qty": "1", "barang_id": 1,
                                                    "alasan": "uji"})).status_code == 403
    assert (await g.get("/inventory/laporan/nilai-persediaan")).status_code == 200
    assert (await g.get("/inventory/laporan/pemakaian")).status_code == 403
    assert [x["kode"] for x in (await g.get("/inventory/laporan")).json()] == ["nilai-persediaan"]
    assert (await a.get("/inventory/permintaan")).status_code == 403
    assert (await a.post("/inventory/master/lokasi", json={"kode": "X", "nama": "X", "jenis": "RAK"})).status_code == 403
    # Koordinator mewarisi semua akses analis (mis. terima spesimen dan worklist hasil).
    assert (await k.get("/hasil/peringatan")).status_code == 200
    assert (await k.post("/inventory/master/lokasi", json={"kode": "RAK2", "nama": "Rak 2",
                                                            "jenis": "RUANG"})).status_code == 201


async def test_permintaan_alur_dan_saran(masuk, db):
    await _siap(masuk)
    k, g = await masuk("KOORDINATOR"), await masuk("LOGISTIK")
    saran = {x["kode"]: x for x in (await k.get("/inventory/saran")).json()}
    assert "KK-CHOL" in saran and float(saran["KK-CHOL"]["saran_beli"]) >= 1
    sup = (await k.get("/inventory/master/supplier")).json()[0]["id"]
    r = await k.post("/inventory/permintaan", json={"tujuan_supplier_id": sup, "item": [
        {"barang_id": saran["KK-CHOL"]["barang_id"], "qty_minta": "2"}]})
    assert r.status_code == 201, r.text
    pid, did = r.json()["id"], r.json()["item"][0]["id"]
    assert (await g.post(f"/inventory/permintaan/{pid}/ajukan")).status_code == 403
    assert (await g.post(f"/inventory/permintaan/{pid}/tolak", json={"alasan": "stok kosong"})).status_code == 403
    assert (await k.post(f"/inventory/permintaan/{pid}/ajukan")).json()["status"] == "DIAJUKAN"
    r = await k.post(f"/inventory/permintaan/{pid}/setujui", json={"qty_disetujui": {str(did): "1"}})
    assert r.status_code == 200 and r.json()["status"] == "DISETUJUI", r.text
    assert float(r.json()["item"][0]["qty_disetujui"]) == 1
    r = await g.post(f"/inventory/permintaan/{pid}/kirim")
    assert r.status_code == 200 and r.json()["status"] == "DIKIRIM", r.text
