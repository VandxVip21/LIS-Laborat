"""Data awal. seed_master: data rujukan yang dibutuhkan semua instalasi.
seed_contoh: data contoh untuk pengembangan/uji, jangan dipakai di produksi."""
from datetime import date
from decimal import Decimal as D

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.models import (
    Alat, AlatTestMap, Dokter, LabKategori, LabTest, LabTestPanel, NilaiRujukan, Pasien, Penjamin, QcMaterial, Role,
    SpesimenTipe, Unit,
)

ROLES = [("ADMIN", "Administrator"), ("SAMPLING", "Petugas Sampling"), ("ANALIS", "Analis / ATLM"),
         ("DOKTER_PK", "Dokter Sp.PK"), ("KASIR", "Kasir"), ("KOORDINATOR", "Koordinator / kepala ruang lab"),
         ("LOGISTIK", "Admin logistik / gudang")]
KATEGORI = [("Hematologi", 1), ("Kimia Klinik", 2), ("Imunoserologi", 3), ("Urinalisa", 4), ("Mikrobiologi", 5)]
SPESIMEN = [  # kode, nama, warna, volume, stabilitas, SNOMED CT
    ("EDTA", "Darah EDTA", "Ungu", D("3"), 24, "445295009"),
    ("SERUM", "Serum", "Merah/Kuning", D("5"), 48, "119364003"),
    ("CITRATE", "Plasma Sitrat", "Biru", D("2.7"), 4, "119361006"),
    ("URINE", "Urine Sewaktu", "-", D("10"), 2, "122575003"),
]
# kode, nama, kategori, spesimen, panel, orderable, tipe, satuan, desimal, loinc, tat, tarif, urutan
TEST = [
    ("DL", "Darah Lengkap", "Hematologi", "EDTA", True, True, "TEKS", None, 0, "58410-2", 60, 85000, 1),
    ("HGB", "Hemoglobin", "Hematologi", "EDTA", False, False, "NUMERIK", "g/dL", 1, "718-7", None, 0, 2),
    ("WBC", "Leukosit", "Hematologi", "EDTA", False, False, "NUMERIK", "10^3/uL", 2, "6690-2", None, 0, 3),
    ("HCT", "Hematokrit", "Hematologi", "EDTA", False, False, "NUMERIK", "%", 1, "4544-3", None, 0, 4),
    ("PLT", "Trombosit", "Hematologi", "EDTA", False, False, "NUMERIK", "10^3/uL", 0, "777-3", None, 0, 5),
    ("GDS", "Glukosa Sewaktu", "Kimia Klinik", "SERUM", False, True, "NUMERIK", "mg/dL", 0, "2345-7", 60, 25000, 10),
]
# kode: (batas mustahil min, maks, delta %, delta hari)  temuan audit T11
MUTU = {
    "HGB": ("1", "25", "20", 7), "WBC": ("0", "500", "50", 7), "HCT": ("5", "80", "20", 7),
    "PLT": ("0", "5000", "50", 7), "GDS": ("5", "2000", None, 7),
}
# kode, jk, min, max, kritis_min, kritis_max, teks
RUJUKAN = [
    ("HGB", "L", "13.0", "17.0", "7.0", "20.0", "13.0 - 17.0"),
    ("HGB", "P", "12.0", "15.0", "7.0", "20.0", "12.0 - 15.0"),
    ("WBC", "S", "4.0", "10.0", "2.0", "30.0", "4.0 - 10.0"),
    ("HCT", "L", "40.0", "48.0", "20.0", "60.0", "40.0 - 48.0"),
    ("HCT", "P", "37.0", "43.0", "20.0", "60.0", "37.0 - 43.0"),
    ("PLT", "S", "150", "400", "20", "1000", "150 - 400"),
    ("GDS", "S", "70", "140", "40", "450", "70 - 140"),
]


INV_KATEGORI = [  # kode, nama, wajib COA saat penerimaan
    ("REAGEN", "Reagen", True), ("KONTROL", "Kontrol QC", True), ("KALIBRATOR", "Kalibrator", True),
    ("BMHP", "Bahan medis habis pakai", False), ("RAPID_TEST", "Rapid test", False),
    ("KIMIA", "Bahan kimia dan pewarna", False), ("MEDIA", "Media kultur", True), ("LAINNYA", "Lain-lain", False),
]


async def seed_inventory_master(s: AsyncSession) -> None:
    from lis.models import InvKategori

    if (await s.execute(select(InvKategori.id).limit(1))).first():
        return
    s.add_all(InvKategori(kode=k, nama=n, wajib_coa=c) for k, n, c in INV_KATEGORI)
    await s.flush()


async def seed_master(s: AsyncSession) -> None:
    await seed_inventory_master(s)
    # Peran dilengkapi satu per satu: migrasi 0010 sudah memasukkan KOORDINATOR dan LOGISTIK ke database baru,
    # jadi adanya peran bukan tanda master sudah diisi.
    ada = set((await s.execute(select(Role.kode))).scalars())
    s.add_all(Role(kode=k, nama=n) for k, n in ROLES if k not in ada)
    if (await s.execute(select(LabTest.id).limit(1))).first():
        return
    kat = {n: LabKategori(nama=n, urutan=u) for n, u in KATEGORI}
    sp = {k: SpesimenTipe(kode=k, nama=n, warna_tabung=w, volume_ml=v, stabilitas_jam=st, snomed_code=sn)
          for k, n, w, v, st, sn in SPESIMEN}
    s.add_all([*kat.values(), *sp.values()])
    await s.flush()
    tes = {}
    for kode, nama, k, spk, panel, orderable, tipe, satuan, des, loinc, tat, tarif, urut in TEST:
        tes[kode] = LabTest(kode=kode, nama=nama, kategori_id=kat[k].id, spesimen_tipe_id=sp[spk].id,
                            is_panel=panel, is_orderable=orderable, tipe_hasil=tipe, satuan=satuan, desimal=des,
                            loinc_code=loinc, tat_menit=tat, tarif=D(tarif), urutan_cetak=urut)
        if kode in MUTU:
            lo, hi, dp, dh = MUTU[kode]
            tes[kode].batas_mustahil_min, tes[kode].batas_mustahil_max = D(lo), D(hi)
            tes[kode].delta_persen, tes[kode].delta_hari = (D(dp) if dp else None), dh
    s.add_all(tes.values())
    await s.flush()
    for kode in ("HGB", "WBC", "HCT", "PLT"):
        s.add(LabTestPanel(panel_id=tes["DL"].id, test_id=tes[kode].id, urutan=tes[kode].urutan_cetak))
    for kode, jk, mn, mx, kmn, kmx, teks in RUJUKAN:
        s.add(NilaiRujukan(test_id=tes[kode].id, jk=jk, nilai_min=D(mn), nilai_max=D(mx),
                           kritis_min=D(kmn), kritis_max=D(kmx), teks_rujukan=teks))
    await s.flush()


async def seed_contoh(s: AsyncSession) -> None:
    if (await s.execute(select(Pasien.id).where(Pasien.no_rm == "045821"))).first():
        return
    s.add_all([
        Pasien(no_rm="045821", nik="3279000000000001", nama="Siti Aminah", jk="P", tgl_lahir=date(1972, 3, 15)),
        Pasien(no_rm="051233", nama="Budi Santoso", jk="L", tgl_lahir=date(1988, 7, 2)),
        Dokter(kode="D0001", nama="dr. Andi", spesialis="Umum"),
        Unit(kode="IGD", nama="Instalasi Gawat Darurat", tipe="IGD"),
        Unit(kode="POLI-PD", nama="Poli Penyakit Dalam", tipe="RAJAL"),
        Penjamin(kode="UMUM", nama="Umum"),
        Penjamin(kode="BPJ", nama="BPJS Kesehatan"),
        Alat(id=1, nama="Sysmex XN-350", merk="Sysmex", protokol="ASTM", koneksi="TCP_SERVER", port="5100",
             bidirectional=True, profil="sysmex-xn"),
        Alat(id=2, nama="Mindray BS-240", merk="Mindray", protokol="HL7", koneksi="TCP_SERVER", port="5200",
             profil="mindray-bs"),
    ])
    await s.flush()
    tes = {t.kode: t.id for t in (await s.execute(select(LabTest))).scalars()}
    for alat_id, kode_alat, kode in [(1, "WBC", "WBC"), (1, "HGB", "HGB"), (1, "HCT", "HCT"), (1, "PLT", "PLT"),
                                     (2, "GLU", "GDS")]:
        s.add(AlatTestMap(alat_id=alat_id, kode_alat=kode_alat, test_id=tes[kode]))
    # Material QC contoh: HGB dua level di Sysmex (temuan audit T2).
    s.add_all([
        QcMaterial(alat_id=1, test_id=tes["HGB"], nama_kontrol="XN Check", no_lot="2611A", level="L1",
                   target_mean=D("6.20"), target_sd=D("0.20")),
        QcMaterial(alat_id=1, test_id=tes["HGB"], nama_kontrol="XN Check", no_lot="2611A", level="L2",
                   target_mean=D("12.40"), target_sd=D("0.30")),
    ])
    await s.flush()


async def seed_inventory_contoh(s: AsyncSession) -> None:
    """Barang, lokasi, aturan pakai, dan batch contoh (docs/12-inventory.md). Tanpa merek dagang."""
    from datetime import timedelta

    from lis.models import (
        InvAturanPakai,
        InvBarang,
        InvKategori,
        InvLokasi,
        InvLokasiAlat,
        InvSupplier,
        InvTemplateHarian,
    )
    from lis.services.inventory import stok

    if (await s.execute(select(InvBarang.id).limit(1))).first():
        return
    kat = {k.kode: k.id for k in (await s.execute(select(InvKategori))).scalars()}
    alat = {a.nama: a.id for a in (await s.execute(select(Alat))).scalars()}
    hema, kimia = alat.get("Sysmex XN-350"), alat.get("Mindray BS-240")
    tes = {t.kode: t.id for t in (await s.execute(select(LabTest))).scalars()}
    sp = {t.kode: t.id for t in (await s.execute(select(SpesimenTipe))).scalars()}

    lok = {
        "GDG": InvLokasi(kode="GDG", nama="Gudang lab", jenis="GUDANG", suhu_min=D(15), suhu_max=D(30),
                         wajib_log_suhu=True),
        "KLK1": InvLokasi(kode="KLK1", nama="Kulkas reagen 1", jenis="KULKAS", suhu_min=D(2), suhu_max=D(8),
                          wajib_log_suhu=True, lokasi_kerja=True),
        "RNG": InvLokasi(kode="RNG", nama="Suhu ruang (meja kerja)", jenis="RUANG", suhu_min=D(15),
                         suhu_max=D(30), wajib_log_suhu=True, lokasi_kerja=True),
    }
    sup = {
        "KSO": InvSupplier(nama="PT Vendor KSO Hematologi", jenis="KSO", kontak="Bagian layanan", no_hp="0811000001"),
        "DIST": InvSupplier(nama="PT Distributor Alkes", jenis="DISTRIBUTOR", kontak="Sales area", no_hp="0811000002"),
        "FAR": InvSupplier(nama="Instalasi Farmasi RS", jenis="FARMASI_RS"),
    }
    s.add_all([*lok.values(), *sup.values()])
    await s.flush()
    for a in (hema, kimia):
        if a:
            s.add(InvLokasiAlat(lokasi_id=lok["KLK1"].id, alat_id=a))
            s.add(InvLokasiAlat(lokasi_id=lok["RNG"].id, alat_id=a))

    def brg(kode, nama, k, beli, pakai, isi, *, alat_id=None, sup_id=None, kso=False, stabil=None, suhu="RUANG",
            minimum="0", lead=7, harga=None):
        return InvBarang(kode=kode, nama=nama, kategori_id=kat[k], alat_id=alat_id, supplier_utama_id=sup_id,
                         is_kso=kso, satuan_beli=beli, satuan_pakai=pakai, isi_per_satuan_beli=D(isi),
                         stabilitas_buka_hari=stabil, suhu_simpan=suhu, stok_minimum=D(minimum), lead_time_hari=lead,
                         harga_terakhir=D(harga) if harga else None)

    b = {
        "DIL": brg("HEM-DIL", "Diluent hematologi 20 L", "REAGEN", "jeriken", "ml", "20000", alat_id=hema,
                   sup_id=sup["KSO"].id, kso=True, stabil=60, minimum="5000", lead=14, harga="1850000"),
        "LYS": brg("HEM-LYS", "Lyse hematologi 500 ml", "REAGEN", "botol", "ml", "500", alat_id=hema,
                   sup_id=sup["KSO"].id, kso=True, stabil=60, suhu="RUANG", minimum="200", lead=14, harga="2400000"),
        "GLU": brg("KK-GLU", "Reagen glukosa GOD-PAP 4x100 ml", "REAGEN", "kit", "tes", "400", alat_id=kimia,
                   sup_id=sup["DIST"].id, stabil=30, suhu="DINGIN", minimum="150", lead=10, harga="1200000"),
        "CHOL": brg("KK-CHOL", "Reagen kolesterol CHOD-PAP 4x100 ml", "REAGEN", "kit", "tes", "400", alat_id=kimia,
                    sup_id=sup["DIST"].id, stabil=30, suhu="DINGIN", minimum="100", lead=10, harga="1350000"),
        "KTRL": brg("HEM-KTRL", "Kontrol hematologi 3 level", "KONTROL", "set", "run level", "18", alat_id=hema,
                    sup_id=sup["KSO"].id, kso=True, stabil=14, suhu="DINGIN", minimum="6", lead=21, harga="3600000"),
        "EDTA": brg("BMHP-EDTA3", "Tabung EDTA 3 ml", "BMHP", "box", "pcs", "100", sup_id=sup["FAR"].id,
                    minimum="100", lead=3, harga="185000"),
        "SER": brg("BMHP-SER5", "Tabung serum 5 ml", "BMHP", "box", "pcs", "100", sup_id=sup["FAR"].id,
                   minimum="100", lead=3, harga="210000"),
        "JRM": brg("BMHP-JRM21", "Jarum 21G", "BMHP", "box", "pcs", "100", sup_id=sup["FAR"].id, minimum="100",
                   lead=3, harga="95000"),
        "NS1": brg("RT-NS1", "Rapid test NS1 dengue", "RAPID_TEST", "kit", "tes", "25", sup_id=sup["DIST"].id,
                   suhu="DINGIN", minimum="25", lead=7, harga="1125000"),
        "GIEM": brg("KIM-GIEMSA", "Pewarna Giemsa 500 ml", "KIMIA", "botol", "ml", "500", sup_id=sup["DIST"].id,
                    stabil=90, minimum="100", lead=7, harga="450000"),
    }
    s.add_all(b.values())
    await s.flush()

    def aturan(k, basis, qty, *, test=None, alat_id=None, spesimen=None, catatan=None):
        s.add(InvAturanPakai(barang_id=b[k].id, basis=basis, qty_per_basis=D(qty), test_id=tes.get(test),
                             alat_id=alat_id, spesimen_tipe_id=sp.get(spesimen), catatan=catatan))

    if hema:
        aturan("DIL", "PER_SAMPEL_ALAT", "28", alat_id=hema, catatan="Diluent terpakai sekali per sampel yang di-run")
        aturan("LYS", "PER_SAMPEL_ALAT", "1", alat_id=hema, catatan="Lyse terpakai sekali per sampel yang di-run")
        aturan("KTRL", "PER_QC_RUN", "1", test="HGB", alat_id=hema,
               catatan="Satu run kontrol; dipasang pada HGB sebagai parameter wakil")
        for kegiatan, dil, lys in (("STARTUP", "180", "6"), ("SHUTDOWN", "120", "4")):
            s.add(InvTemplateHarian(alat_id=hema, barang_id=b["DIL"].id, kegiatan=kegiatan, qty=D(dil)))
            s.add(InvTemplateHarian(alat_id=hema, barang_id=b["LYS"].id, kegiatan=kegiatan, qty=D(lys)))
    aturan("GLU", "PER_PARAMETER", "1", test="GDS", catatan="1 tes glukosa = 1 tes reagen")
    aturan("EDTA", "PER_SPESIMEN", "1", spesimen="EDTA")
    aturan("SER", "PER_SPESIMEN", "1", spesimen="SERUM")
    await s.flush()

    hari_ini = date.today()

    async def masuk(k, lokasi, lot, ed_hari, qty):
        harga = (b[k].harga_terakhir / b[k].isi_per_satuan_beli).quantize(D("0.0001")) if b[k].harga_terakhir else None
        await stok.tambah(s, barang_id=b[k].id, lokasi_id=lok[lokasi].id, no_lot=lot,
                          tgl_expired=hari_ini + timedelta(days=ed_hari) if ed_hari is not None else None,
                          qty=D(qty), jenis="MASUK", harga_satuan=harga, tgl_terima=hari_ini, alasan="Stok awal contoh")

    await masuk("DIL", "RNG", "DL2611", 240, "20000")
    await masuk("DIL", "GDG", "DL2612", 300, "40000")
    await masuk("LYS", "RNG", "LY2610", 25, "450")       # ED dekat (<= 30 hari)
    await masuk("LYS", "GDG", "LY2612", 200, "1000")
    await masuk("GLU", "KLK1", "GL2609", 55, "380")      # ED <= 60 hari
    await masuk("GLU", "GDG", "GL2612", 330, "800")
    await masuk("CHOL", "KLK1", "CH2611", 85, "60")      # di bawah stok minimum, ED <= 90 hari
    await masuk("KTRL", "KLK1", "QC2611", 40, "5")
    await masuk("EDTA", "RNG", "-", None, "260")
    await masuk("SER", "RNG", "-", None, "80")           # di bawah stok minimum
    await masuk("JRM", "RNG", "-", None, "400")
    await masuk("NS1", "KLK1", "NS2610", 20, "40")
    await masuk("GIEM", "RNG", "GM2605", 150, "350")
