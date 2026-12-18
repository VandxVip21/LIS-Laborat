"""Dashboard lab, laporan TAT (turnaround time) dan laporan manajemen (manual Bab 28.2).

TAT dihitung per pemeriksaan yang dipesan (item order): dari tabung diterima di lab sampai seluruh hasil item itu
divalidasi dokter. Item yang belum selesai divalidasi tidak dihitung.
"""
from datetime import date, datetime, timedelta
from statistics import median

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.errors import TidakValid
from lis.core.waktu import hari_ini, zona
from lis.models import (
    Alat, Hasil, InstrumentMessage, LabOrder, LabOrderItem, LabTest, NilaiKritisLapor, QcMaterial, Spesimen,
)
from lis.services.order import rentang_hari

KRITIS = ("LL", "HH")


def rentang(dari: date, sampai: date) -> tuple[datetime, datetime]:
    if sampai < dari:
        raise TidakValid("RENTANG_TIDAK_VALID", "Tanggal akhir tidak boleh sebelum tanggal awal.")
    if (sampai - dari).days > 366:
        raise TidakValid("RENTANG_TIDAK_VALID", "Rentang laporan paling lama satu tahun.")
    return rentang_hari(dari)[0], rentang_hari(sampai)[1]


def _persentil(nilai: list[float], p: float) -> float:
    s = sorted(nilai)
    k = (len(s) - 1) * p
    i = int(k)
    return s[i] if i + 1 >= len(s) else s[i] + (s[i + 1] - s[i]) * (k - i)


async def _tat_item(db: AsyncSession, syarat) -> list[tuple[int, float]]:
    """(test_id item, menit terima->validasi) untuk item yang seluruh hasilnya sudah divalidasi."""
    rows = await db.execute(
        select(LabOrderItem.test_id, func.min(Spesimen.waktu_terima), func.max(Hasil.validated_at))
        .join(Hasil, Hasil.order_item_id == LabOrderItem.id).join(LabOrder, LabOrder.id == LabOrderItem.order_id)
        .outerjoin(Spesimen, Spesimen.id == Hasil.spesimen_id)
        .where(LabOrderItem.status == "AKTIF", LabOrder.status != "BATAL", syarat)
        .group_by(LabOrderItem.id, LabOrderItem.test_id)
        .having(func.bool_and(Hasil.status == "VALIDASI")))
    return [(tid, (selesai - terima).total_seconds() / 60) for tid, terima, selesai in rows if terima and selesai]


async def tat(db: AsyncSession, dari: date, sampai: date) -> list[dict]:
    awal, akhir = rentang(dari, sampai)
    per_tes: dict[int, list[float]] = {}
    for tid, menit in await _tat_item(db, and_(LabOrder.tgl_order >= awal, LabOrder.tgl_order < akhir)):
        per_tes.setdefault(tid, []).append(menit)
    tes = {t.id: t for t in (await db.execute(select(LabTest).where(LabTest.id.in_(list(per_tes))))).scalars()}
    hasil = []
    for tid, m in per_tes.items():
        t = tes[tid]
        dalam = sum(1 for x in m if t.tat_menit and x <= t.tat_menit) if t.tat_menit else None
        hasil.append({"kode": t.kode, "nama": t.nama, "target_menit": t.tat_menit, "jumlah": len(m),
                      "median_menit": round(median(m)), "p90_menit": round(_persentil(m, 0.9)),
                      "terlama_menit": round(max(m)), "dalam_target": dalam,
                      "persen_dalam_target": round(dalam * 100 / len(m)) if dalam is not None else None})
    return sorted(hasil, key=lambda x: x["kode"])


async def _kritis(db: AsyncSession, awal: datetime, akhir: datetime) -> dict:
    from lis.api.pengaturan import angka

    batas = await angka(db, "batas_lapor_kritis_menit")
    pertama = (select(func.min(NilaiKritisLapor.waktu_lapor))
               .where(NilaiKritisLapor.hasil_id == Hasil.id, NilaiKritisLapor.nilai == Hasil.nilai).scalar_subquery())
    rows = (await db.execute(
        select(Hasil.input_at, pertama).join(LabOrder, LabOrder.id == Hasil.order_id)
        .where(Hasil.flag.in_(KRITIS), Hasil.nilai.is_not(None), LabOrder.status != "BATAL",
               Hasil.input_at >= awal, Hasil.input_at < akhir))).all()
    menit = [max(0.0, (lapor - masuk).total_seconds() / 60) for masuk, lapor in rows if lapor and masuk]
    return {"jumlah": len(rows), "dilaporkan": len(menit), "batas_menit": batas,
            "tepat_waktu": sum(1 for m in menit if m <= batas),
            "median_menit_lapor": round(median(menit)) if menit else None}


async def manajemen(db: AsyncSession, dari: date, sampai: date) -> dict:
    awal, akhir = rentang(dari, sampai)
    dalam = and_(LabOrder.tgl_order >= awal, LabOrder.tgl_order < akhir, LabOrder.status != "BATAL")
    jml_order, jml_pasien = (await db.execute(
        select(func.count(), func.count(func.distinct(LabOrder.pasien_id))).where(dalam))).one()
    volume = [{"kode": k, "nama": n, "jumlah": j} for k, n, j in await db.execute(
        select(LabTest.kode, LabTest.nama, func.count()).join(LabOrderItem, LabOrderItem.test_id == LabTest.id)
        .join(LabOrder, LabOrder.id == LabOrderItem.order_id).where(dalam, LabOrderItem.status == "AKTIF")
        .group_by(LabTest.kode, LabTest.nama).order_by(func.count().desc(), LabTest.kode))]
    bulan = func.to_char(func.timezone(zona().key, LabOrder.tgl_order), "YYYY-MM")
    item = (select(func.count()).where(LabOrderItem.order_id == LabOrder.id, LabOrderItem.status == "AKTIF")
            .scalar_subquery())
    per_bulan = [{"bulan": b, "order": o, "pemeriksaan": p} for b, o, p in await db.execute(
        select(bulan, func.count(), func.sum(item)).where(dalam).group_by(bulan).order_by(bulan))]
    sp = and_(Spesimen.order_id == LabOrder.id, dalam)
    tabung = (await db.execute(select(func.count()).select_from(Spesimen).join(LabOrder, sp)
                               .where(Spesimen.status.in_(("DITERIMA", "DITOLAK"))))).scalar()
    alasan = [{"alasan": a, "jumlah": j} for a, j in await db.execute(
        select(Spesimen.alasan_tolak, func.count()).join(LabOrder, sp).where(Spesimen.status == "DITOLAK")
        .group_by(Spesimen.alasan_tolak).order_by(func.count().desc(), Spesimen.alasan_tolak))]
    ditolak = sum(x["jumlah"] for x in alasan)
    return {
        "dari": dari, "sampai": sampai,
        "ringkasan": {"order": jml_order, "pasien": jml_pasien, "pemeriksaan": sum(v["jumlah"] for v in volume)},
        "volume": volume, "per_bulan": per_bulan,
        "penolakan": {"tabung": tabung, "ditolak": ditolak,
                      "persen": round(ditolak * 100 / tabung, 1) if tabung else 0, "alasan": alasan},
        "kritis": await _kritis(db, awal, akhir),
    }


async def dashboard(db: AsyncSession) -> dict:
    from lis.api.alat import hidup
    from lis.services.hasil import daftar_kerja, peringatan
    from lis.services.qc import _aktif, _status_hari_ini

    tgl = hari_ini()
    awal, akhir = rentang_hari(tgl)
    total, cito, batal = (await db.execute(select(
        func.count(), func.count().filter(LabOrder.prioritas == "CITO"), func.count().filter(LabOrder.status == "BATAL"))
        .where(LabOrder.tgl_order >= awal, LabOrder.tgl_order < akhir))).one()
    sampling = (await db.execute(select(func.count()).where(LabOrder.status.in_(("ORDER", "SAMPLING"))))).scalar()
    penerimaan = (await db.execute(select(func.count()).select_from(Spesimen).join(LabOrder, LabOrder.id == Spesimen.order_id)
                                   .where(Spesimen.status == "DIAMBIL", LabOrder.status != "BATAL"))).scalar()
    p = await peringatan(db)
    menit = [m for _, m in await _tat_item(db, and_(Hasil.validated_at >= awal, Hasil.validated_at < akhir))]
    material = [m for m in (await db.execute(select(QcMaterial))).scalars() if _aktif(m)]
    status_qc = await _status_hari_ini(db, [m.id for m in material])
    tindakan = dict((await db.execute(
        select(InstrumentMessage.alat_id, func.count()).where(InstrumentMessage.perlu_tindakan,
                                                              InstrumentMessage.ditangani_at.is_(None))
        .group_by(InstrumentMessage.alat_id))).all())
    alat = [{"id": a.id, "nama": a.nama, "status_koneksi": a.status_koneksi, "hidup": hidup(a.status_waktu),
             "perlu_tindakan": tindakan.get(a.id, 0)}
            for a in (await db.execute(select(Alat).where(Alat.aktif.is_(True)).order_by(Alat.nama))).scalars()]
    tolak = (await db.execute(select(func.count()).select_from(Spesimen).join(LabOrder, LabOrder.id == Spesimen.order_id)
                              .where(Spesimen.status == "DITOLAK", LabOrder.tgl_order >= awal - timedelta(days=1),
                                     LabOrder.tgl_order < akhir))).scalar()
    return {
        "tanggal": tgl,
        "order": {"total": total, "cito": cito, "batal": batal},
        "antrean": {"sampling": sampling, "penerimaan": penerimaan,
                    "isi": len(await daftar_kerja(db, "isi")), "verifikasi": len(await daftar_kerja(db, "verifikasi")),
                    "validasi": len(await daftar_kerja(db, "validasi"))},
        "kritis": {"belum_lapor": p["kritis_belum_lapor"], "terlambat": p["kritis_terlambat"],
                   "batas_menit": p["batas_menit"]},
        "revisi_belum_disampaikan": p["revisi_belum_disampaikan"],
        "tat": {"jumlah": len(menit), "median_menit": round(median(menit)) if menit else None},
        "qc": {"material": len(material),
               "diterima": sum(1 for m in material if status_qc.get(m.id) == "DITERIMA"),
               "peringatan": sum(1 for m in material if status_qc.get(m.id) == "PERINGATAN"),
               "ditolak": sum(1 for m in material if status_qc.get(m.id) == "DITOLAK"),
               "belum": sum(1 for m in material if m.id not in status_qc)},
        "alat": alat, "layanan_alat_mati": p["layanan_alat_mati"],
        "tolak": tolak,
    }
