"""Inventory: inti stok (FEFO, stok tidak pernah minus, pemakaian tertunda, buka vial, kartu stok append-only)."""
from datetime import date, timedelta
from decimal import Decimal as D

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from lis.models import InvBarang, InvBatch, InvBuka, InvKategori, InvLokasi, InvMutasi, InvPemakaianTertunda
from lis.services.inventory import stok
from lis.services.inventory.operasi import kadaluarsa_buka
from tests.conftest import buat_user

HARI = date.today()


async def _barang(db, kode="KK-GLU", stabil=None, perlu_lot=True) -> tuple[int, int]:
    kat = (await db.execute(select(InvKategori.id).where(InvKategori.kode == "REAGEN"))).scalar_one()
    lok = InvLokasi(kode=f"L-{kode}", nama="Kulkas uji", jenis="KULKAS", lokasi_kerja=True)
    b = InvBarang(kode=kode, nama=f"Barang {kode}", kategori_id=kat, satuan_beli="kit", satuan_pakai="tes",
                  isi_per_satuan_beli=D(100), stabilitas_buka_hari=stabil, perlu_lot=perlu_lot)
    db.add_all([lok, b])
    await db.flush()
    return b.id, lok.id


async def _masuk(db, barang_id, lokasi_id, lot, ed_hari, qty) -> InvBatch:
    return await stok.tambah(db, barang_id=barang_id, lokasi_id=lokasi_id, no_lot=lot,
                             tgl_expired=HARI + timedelta(days=ed_hari) if ed_hari is not None else None,
                             qty=D(qty), jenis="MASUK", harga_satuan=D(1000), tgl_terima=HARI)


async def test_fefo_memakai_ed_terdekat_dulu_lalu_lintas_batch(db):
    bid, lid = await _barang(db)
    jauh = await _masuk(db, bid, lid, "LOT-JAUH", 200, 50)
    tanpa_ed = await _masuk(db, bid, lid, "LOT-NULL", None, 50)
    dekat = await _masuk(db, bid, lid, "LOT-DEKAT", 20, 10)
    k = await stok.pakai_fefo(db, barang_id=bid, qty=D(15), jenis="PAKAI_PASIEN", lokasi_ids=[lid])
    assert [(m.batch_id, m.qty) for m in k.mutasi] == [(dekat.id, D(-10)), (jauh.id, D(-5))]
    assert (dekat.qty, dekat.status, jauh.qty, tanpa_ed.qty) == (0, "HABIS", 45, 50)
    assert k.tertunda is None


async def test_fefo_mendahulukan_vial_yang_sudah_dibuka(db):
    bid, lid = await _barang(db, stabil=30)
    dekat = await _masuk(db, bid, lid, "LOT-A", 20, 10)
    dibuka = await _masuk(db, bid, lid, "LOT-B", 200, 10)
    db.add(InvBuka(batch_id=dibuka.id, tgl_buka=text("now()"), tgl_kadaluarsa_buka=HARI + timedelta(days=5),
                   dibuka_oleh=await buat_user("ANALIS")))
    await db.flush()
    k = await stok.pakai_fefo(db, barang_id=bid, qty=D(1), jenis="PAKAI_PASIEN", lokasi_ids=[lid])
    assert k.mutasi[0].batch_id == dibuka.id and dekat.qty == 10


async def test_batch_kedaluwarsa_dan_karantina_tidak_dipakai(db):
    bid, lid = await _barang(db)
    lewat = await _masuk(db, bid, lid, "LOT-LEWAT", -1, 10)
    karantina = await _masuk(db, bid, lid, "LOT-KAR", 100, 10)
    karantina.status = "KARANTINA"
    await db.flush()
    k = await stok.pakai_fefo(db, barang_id=bid, qty=D(2), jenis="PAKAI_PASIEN", lokasi_ids=[lid])
    assert k.mutasi == [] and k.tertunda.qty == 2
    assert (lewat.qty, karantina.qty) == (10, 10)
    with pytest.raises(stok.AturanDilanggar) as e:
        await stok.kurangi_batch(db, lewat.id, D(1), "PAKAI_PASIEN")
    assert e.value.kode == "BATCH_KADALUARSA"


async def test_stok_kurang_menjadi_pemakaian_tertunda_tanpa_minus(db):
    bid, lid = await _barang(db)
    b = await _masuk(db, bid, lid, "LOT-1", 100, 5)
    k = await stok.pakai_fefo(db, barang_id=bid, qty=D(8), jenis="PAKAI_PASIEN", lokasi_ids=[lid], ref_tabel="hasil",
                              ref_id=1)
    assert (b.qty, b.status, k.terpakai, k.tertunda.qty, k.tertunda.lokasi_id) == (0, "HABIS", 5, 3, lid)
    with pytest.raises(stok.StokKurang):
        await stok.pakai_fefo(db, barang_id=bid, qty=D(1), jenis="RUSAK", lokasi_ids=[lid], tunda=False)
    # Stok baru masuk: tertunda diselesaikan dari stok yang ada.
    await _masuk(db, bid, lid, "LOT-2", 150, 2)
    assert await stok.selesaikan_tertunda(db, bid, None, "uji") == 2
    t = (await db.execute(select(InvPemakaianTertunda))).scalar_one()
    assert (t.status, t.qty) == ("TERBUKA", 1)  # sebagian: sisa 1 masih tertunda
    await _masuk(db, bid, lid, "LOT-3", 150, 5)
    await stok.selesaikan_tertunda(db, bid, None, "uji")
    await db.flush()
    assert (await db.execute(select(InvPemakaianTertunda.status))).scalar_one() == "SELESAI"
    assert (await db.execute(text("SELECT min(qty) FROM inv_batch"))).scalar() >= 0


def test_kedaluwarsa_setelah_dibuka_adalah_yang_lebih_dulu():
    buka = date(2026, 12, 1)
    assert kadaluarsa_buka(buka, date(2027, 6, 1), 30) == date(2026, 12, 31)   # stabilitas lebih dulu
    assert kadaluarsa_buka(buka, date(2026, 12, 10), 30) == date(2026, 12, 10)  # ED lot lebih dulu
    assert kadaluarsa_buka(buka, None, 7) == date(2026, 12, 8)
    assert kadaluarsa_buka(buka, date(2027, 1, 1), None) == date(2027, 1, 1)
    with pytest.raises(stok.AturanDilanggar):
        kadaluarsa_buka(buka, None, None)


async def test_lot_sama_ed_berbeda_ditolak(db):
    bid, lid = await _barang(db)
    await _masuk(db, bid, lid, "LOT-1", 100, 5)
    with pytest.raises(stok.AturanDilanggar) as e:
        await _masuk(db, bid, lid, "LOT-1", 120, 5)
    assert e.value.kode == "ED_BERBEDA"


async def test_kartu_stok_tidak_bisa_diubah_atau_dihapus(db):
    bid, lid = await _barang(db)
    await _masuk(db, bid, lid, "LOT-1", 100, 5)
    await db.commit()
    mid = (await db.execute(select(InvMutasi.id))).scalar_one()
    for sql in ("UPDATE inv_mutasi SET qty = 99 WHERE id = :i", "DELETE FROM inv_mutasi WHERE id = :i"):
        with pytest.raises(DBAPIError, match="inv_mutasi"):
            await db.execute(text(sql), {"i": mid})
        await db.rollback()
    assert (await db.execute(select(InvMutasi.qty))).scalar_one() == 5


async def test_saldo_kartu_stok_mengikuti_batch(db):
    bid, lid = await _barang(db)
    b = await _masuk(db, bid, lid, "LOT-1", 100, 10)
    await stok.pakai_fefo(db, barang_id=bid, qty=D(3), jenis="PAKAI_PASIEN", lokasi_ids=[lid])
    await stok.sesuaikan_batch(db, b.id, D(-20), ref_tabel="inv_opname", ref_id=1, user_id=None, alasan="uji")
    rows = (await db.execute(select(InvMutasi.jenis, InvMutasi.qty, InvMutasi.saldo_batch_setelah)
                             .order_by(InvMutasi.id))).all()
    assert [tuple(r) for r in rows] == [("MASUK", 10, 10), ("PAKAI_PASIEN", -3, 7), ("PENYESUAIAN", -7, 0)]
