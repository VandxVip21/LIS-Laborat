import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from lis.seed import seed_master

TABEL = {
    "roles", "users", "sesi", "audit_log", "pengaturan", "nomor_urut", "pasien", "dokter", "unit",
    "penjamin", "lab_kategori", "spesimen_tipe", "lab_test", "lab_test_panel", "nilai_rujukan", "alat",
    "alat_test_map", "lab_order", "lab_order_item", "spesimen", "hasil", "hasil_riwayat",
    "nilai_kritis_lapor", "instrument_message", "qc_material", "qc_hasil", "integrasi_outbox",
}


async def test_semua_tabel_ada(db):
    ada = set((await db.execute(text(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public'"
    ))).scalars())
    assert TABEL <= ada


async def test_check_status_order(db):
    await db.execute(text(
        "INSERT INTO pasien (no_rm, nama, jk, tgl_lahir) VALUES ('X1','A','L','2000-01-01')"
    ))
    with pytest.raises(IntegrityError):
        await db.execute(text(
            "INSERT INTO lab_order (no_order, no_lab, pasien_id, status) VALUES ('O1','1',1,'NGAWUR')"
        ))
    await db.rollback()


async def test_seed_master(db):
    q = lambda sql: db.execute(text(sql))  # noqa: E731
    assert (await q("SELECT count(*) FROM roles")).scalar() == 7
    assert (await q("SELECT count(*) FROM lab_kategori")).scalar() == 5
    assert (await q("SELECT count(*) FROM spesimen_tipe")).scalar() == 4
    anggota = (await q(
        "SELECT t.kode FROM lab_test_panel p JOIN lab_test pn ON pn.id=p.panel_id "
        "JOIN lab_test t ON t.id=p.test_id WHERE pn.kode='DL' ORDER BY p.urutan"
    )).scalars().all()
    assert anggota == ["HGB", "WBC", "HCT", "PLT"]
    jk = (await q(
        "SELECT r.jk FROM nilai_rujukan r JOIN lab_test t ON t.id=r.test_id WHERE t.kode='HGB' ORDER BY r.jk"
    )).scalars().all()
    assert jk == ["L", "P"]


async def test_seed_master_tetap_mengisi_master_setelah_migrasi_menambah_peran(db):
    # Migrasi 0010 sudah memasukkan peran KOORDINATOR dan LOGISTIK ke database baru. Seed pertama setelah
    # `lis migrasi` tetap harus mengisi katalog pemeriksaan dan peran lainnya.
    await db.execute(text("DELETE FROM roles WHERE kode NOT IN ('KOORDINATOR', 'LOGISTIK')"))
    await db.execute(text("TRUNCATE lab_kategori, spesimen_tipe, lab_test RESTART IDENTITY CASCADE"))
    await seed_master(db)
    await db.flush()
    assert (await db.execute(text("SELECT count(*) FROM roles"))).scalar() == 7
    assert (await db.execute(text("SELECT count(*) FROM lab_test WHERE kode IN ('WBC', 'GDS')"))).scalar() == 2


async def test_timestamptz(db):
    tipe = (await db.execute(text(
        "SELECT data_type FROM information_schema.columns WHERE table_name='lab_order' AND column_name='tgl_order'"
    ))).scalar()
    assert tipe == "timestamp with time zone"


async def test_kolom_tambahan(db):
    kolom = set((await db.execute(text(
        "SELECT table_name||'.'||column_name FROM information_schema.columns WHERE table_schema='public'"
    ))).scalars())
    assert {
        "spesimen_tipe.snomed_code", "users.terakhir_login", "users.wajib_ganti_password",
        "lab_order.dibatalkan_oleh", "lab_order.alasan_batal", "hasil.revisi",
    } <= kolom
