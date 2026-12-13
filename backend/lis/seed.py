"""Data awal. seed_master: data rujukan yang dibutuhkan semua instalasi.
seed_contoh: data contoh untuk pengembangan/uji, jangan dipakai di produksi."""
from datetime import date
from decimal import Decimal as D

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.models import (
    Alat, AlatTestMap, Dokter, QcMaterial, LabKategori, LabTest, LabTestPanel, NilaiRujukan, Pasien, Penjamin, Role,
    SpesimenTipe, Unit,
)

ROLES = [("ADMIN", "Administrator"), ("SAMPLING", "Petugas Sampling"), ("ANALIS", "Analis / ATLM"),
         ("DOKTER_PK", "Dokter Sp.PK"), ("KASIR", "Kasir")]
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


async def seed_master(s: AsyncSession) -> None:
    if (await s.execute(select(Role.id).limit(1))).first():
        return
    s.add_all(Role(kode=k, nama=n) for k, n in ROLES)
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
