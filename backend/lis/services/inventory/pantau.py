"""Log suhu, peringatan dashboard, dan laporan inventory. Tidak commit."""
import calendar
from datetime import timezone, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.errors import AturanDilanggar, TidakDitemukan
from lis.core.waktu import hari_ini, zona
from lis.models import (
    Hasil, InvAturanPakai, InvBarang, InvBatch, InvBuka, InvKategori, InvLogSuhu, InvLokasi, InvMutasi, InvOpname,
    InvOpnameDetail, InvPemakaianTertunda, InvSupplier, LabOrder, LabTest, User,
)
from lis.models.inventory import JENIS_PAKAI
from lis.services.inventory import stok

SESI_WAJIB = ("PAGI", "SORE")  # akreditasi: minimal 2x sehari
HAMPIR_HABIS_STABIL_HARI = 3
NOL = Decimal(0)


# ---------------------------------------------------------------- log suhu
async def simpan_suhu(db: AsyncSession, data, user: User) -> InvLogSuhu:
    lok = await db.get(InvLokasi, data.lokasi_id)
    if lok is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Lokasi tidak ditemukan.")
    if data.tanggal > hari_ini():
        raise AturanDilanggar("TANGGAL_DEPAN", "Log suhu tidak boleh untuk tanggal yang belum terjadi.")
    luar = (lok.suhu_min is not None and data.suhu < lok.suhu_min) or (lok.suhu_max is not None and data.suhu > lok.suhu_max)
    if luar and not data.tindakan:
        raise AturanDilanggar("TINDAKAN_WAJIB", f"Suhu {data.suhu} °C di luar rentang {lok.suhu_min} s.d. "
                              f"{lok.suhu_max} °C. Tulis tindakan yang dilakukan.")
    log = (await db.execute(select(InvLogSuhu).where(
        InvLogSuhu.lokasi_id == lok.id, InvLogSuhu.tanggal == data.tanggal, InvLogSuhu.sesi == data.sesi,
    ).with_for_update())).scalar_one_or_none()
    aksi = "UBAH_LOG_SUHU" if log else "LOG_SUHU"
    if log is None:
        log = InvLogSuhu(lokasi_id=lok.id, tanggal=data.tanggal, sesi=data.sesi, suhu=data.suhu, petugas_id=user.id)
        db.add(log)
    log.suhu, log.kelembapan, log.tindakan, log.di_luar_rentang = data.suhu, data.kelembapan, data.tindakan, luar
    log.petugas_id, log.waktu = user.id, datetime.now(timezone.utc)
    await db.flush()
    await catat_audit(db, user.id, aksi, "inv_log_suhu", log.id, {"lokasi": lok.kode, "sesi": data.sesi,
                                                                  "di_luar_rentang": luar})
    return log


async def suhu_belum_diisi(db: AsyncSession, tanggal: date | None = None) -> list[dict]:
    tgl = tanggal or hari_ini()
    lokasi = list((await db.execute(select(InvLokasi).where(
        InvLokasi.aktif.is_(True), InvLokasi.wajib_log_suhu.is_(True)).order_by(InvLokasi.nama))).scalars())
    ada = set((await db.execute(select(InvLogSuhu.lokasi_id, InvLogSuhu.sesi).where(InvLogSuhu.tanggal == tgl))).all())
    return [{"lokasi_id": lk.id, "lokasi": lk.nama, "sesi": s} for lk in lokasi for s in SESI_WAJIB if (lk.id, s) not in ada]


async def rekap_suhu(db: AsyncSession, lokasi_id: int, bulan: str) -> dict:
    """Tabel harian x sesi satu lokasi satu bulan, untuk dicetak (akreditasi)."""
    lok = await db.get(InvLokasi, lokasi_id)
    if lok is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Lokasi tidak ditemukan.")
    th, bl = (int(x) for x in bulan.split("-"))
    awal = date(th, bl, 1)
    akhir = date(th, bl, calendar.monthrange(th, bl)[1])
    rows = (await db.execute(select(InvLogSuhu, User.nama).join(User, User.id == InvLogSuhu.petugas_id).where(
        InvLogSuhu.lokasi_id == lokasi_id, InvLogSuhu.tanggal.between(awal, akhir)))).all()
    isi = {(log.tanggal, log.sesi): (log, nama) for log, nama in rows}
    hari = []
    for i in range(akhir.day):
        tgl = awal + timedelta(days=i)
        sel = {}
        for s in ("PAGI", "SIANG", "SORE", "MALAM"):
            if (tgl, s) in isi:
                log, nama = isi[(tgl, s)]
                sel[s] = {"suhu": log.suhu, "kelembapan": log.kelembapan, "luar": log.di_luar_rentang,
                          "tindakan": log.tindakan, "petugas": nama,
                          "jam": log.waktu.astimezone(zona()).strftime("%H:%M")}
        hari.append({"tanggal": tgl, "sesi": sel})
    return {"lokasi": {"id": lok.id, "kode": lok.kode, "nama": lok.nama, "suhu_min": lok.suhu_min,
                       "suhu_max": lok.suhu_max}, "bulan": bulan, "hari": hari,
            "di_luar_rentang": sum(1 for log, _ in rows if log.di_luar_rentang),
            "terisi": len(rows), "wajib": akhir.day * len(SESI_WAJIB)}


# ---------------------------------------------------------------- dashboard
async def _stok_tersedia_semua(db: AsyncSession) -> dict[int, Decimal]:
    hari = hari_ini()
    return dict((await db.execute(select(InvBatch.barang_id, func.sum(InvBatch.qty)).where(
        InvBatch.status == "TERSEDIA", (InvBatch.tgl_expired.is_(None)) | (InvBatch.tgl_expired >= hari),
    ).group_by(InvBatch.barang_id))).all())


async def dashboard(db: AsyncSession) -> dict:
    hari = hari_ini()
    tersedia = await _stok_tersedia_semua(db)
    barang = list((await db.execute(select(InvBarang).where(InvBarang.aktif.is_(True)).order_by(InvBarang.nama))).scalars())
    menipis = [{"barang_id": b.id, "kode": b.kode, "nama": b.nama, "satuan": b.satuan_pakai,
                "tersedia": tersedia.get(b.id, NOL), "minimum": b.stok_minimum}
               for b in barang if b.stok_minimum > 0 and tersedia.get(b.id, NOL) < b.stok_minimum]
    ed = (await db.execute(select(InvBatch, InvBarang, InvLokasi).join(InvBarang, InvBarang.id == InvBatch.barang_id)
                           .join(InvLokasi, InvLokasi.id == InvBatch.lokasi_id).where(
        InvBatch.qty > 0, InvBatch.status.in_(("TERSEDIA", "KARANTINA", "KADALUARSA")),
        InvBatch.tgl_expired <= hari + timedelta(days=90)).order_by(InvBatch.tgl_expired))).all()
    vial = (await db.execute(select(InvBuka, InvBatch, InvBarang).join(InvBatch, InvBatch.id == InvBuka.batch_id)
                             .join(InvBarang, InvBarang.id == InvBatch.barang_id).where(
        InvBuka.status == "AKTIF", InvBuka.tgl_kadaluarsa_buka <= hari + timedelta(days=HAMPIR_HABIS_STABIL_HARI),
    ).order_by(InvBuka.tgl_kadaluarsa_buka))).all()
    tertunda = (await db.execute(select(InvPemakaianTertunda, InvBarang).join(
        InvBarang, InvBarang.id == InvPemakaianTertunda.barang_id).where(InvPemakaianTertunda.status == "TERBUKA")
        .order_by(InvPemakaianTertunda.created_at.desc()))).all()
    karantina = (await db.execute(select(func.count()).where(InvBatch.status == "KARANTINA", InvBatch.qty > 0))).scalar()
    return {
        "stok_menipis": menipis,
        "akan_kedaluwarsa": [{
            "batch_id": b.id, "kode": b.kode, "barang": br.nama, "no_lot": b.no_lot, "lokasi": lk.nama, "qty": b.qty,
            "satuan": br.satuan_pakai, "tgl_expired": b.tgl_expired, "sisa_hari": (b.tgl_expired - hari).days,
            "status": b.status} for b, br, lk in ed],
        "vial_hampir_habis_stabil": [{
            "buka_id": v.id, "barang": br.nama, "no_lot": b.no_lot, "tgl_buka": v.tgl_buka,
            "tgl_kadaluarsa_buka": v.tgl_kadaluarsa_buka, "sisa_hari": (v.tgl_kadaluarsa_buka - hari).days}
            for v, b, br in vial],
        "suhu_belum_diisi": await suhu_belum_diisi(db),
        "pemakaian_tertunda": [{
            "id": t.id, "barang": br.nama, "satuan": br.satuan_pakai, "qty": t.qty, "jenis": t.jenis,
            "alasan": t.alasan, "created_at": t.created_at} for t, br in tertunda],
        "karantina": karantina,
        "grafik": await grafik_pemakaian(db),
    }


async def ringkas_peringatan(db: AsyncSession) -> dict:
    """Angka kecil untuk lencana menu (dipanggil tiap menit)."""
    hari = hari_ini()
    tersedia = await _stok_tersedia_semua(db)
    menipis = sum(1 for bid, mn in (await db.execute(select(InvBarang.id, InvBarang.stok_minimum).where(
        InvBarang.aktif.is_(True), InvBarang.stok_minimum > 0))).all() if tersedia.get(bid, NOL) < mn)
    ed30 = (await db.execute(select(func.count()).where(
        InvBatch.qty > 0, InvBatch.status.in_(("TERSEDIA", "KADALUARSA")),
        InvBatch.tgl_expired <= hari + timedelta(days=30)))).scalar()
    tertunda = (await db.execute(select(func.count()).where(InvPemakaianTertunda.status == "TERBUKA"))).scalar()
    return {"stok_menipis": menipis, "kedaluwarsa_30_hari": ed30, "pemakaian_tertunda": tertunda,
            "suhu_belum_diisi": len(await suhu_belum_diisi(db))}


async def grafik_pemakaian(db: AsyncSession, bulan: int = 6) -> list[dict]:
    """Nilai rupiah per bulan: dipakai (PAKAI_*) dan terbuang (RUSAK, KADALUARSA). Nilai bisa dijumlah lintas barang,
    jumlah satuan tidak."""
    sekarang = hari_ini().replace(day=1)
    awal = sekarang
    for _ in range(bulan - 1):
        awal = (awal - timedelta(days=1)).replace(day=1)
    bln = func.to_char(func.timezone(str(zona()), InvMutasi.created_at), "YYYY-MM")
    nilai = -InvMutasi.qty * func.coalesce(InvMutasi.harga_satuan, 0)
    rows = (await db.execute(select(
        bln, func.sum(case((InvMutasi.jenis.in_(JENIS_PAKAI), nilai), else_=0)),
        func.sum(case((InvMutasi.jenis.in_(("RUSAK", "KADALUARSA")), nilai), else_=0)),
    ).where(InvMutasi.created_at >= datetime(awal.year, awal.month, 1, tzinfo=zona())).group_by(bln))).all()
    per = {b: (p or NOL, t or NOL) for b, p, t in rows}
    hasil, d = [], awal
    for _ in range(bulan):
        k = d.strftime("%Y-%m")
        hasil.append({"bulan": k, "dipakai": stok.q(per.get(k, (NOL, NOL))[0]),
                      "terbuang": stok.q(per.get(k, (NOL, NOL))[1])})
        d = (d + timedelta(days=32)).replace(day=1)
    return hasil


# ---------------------------------------------------------------- laporan
def _waktu(dari: date, sampai: date):
    z = zona()
    return datetime(dari.year, dari.month, dari.day, tzinfo=z), datetime(sampai.year, sampai.month, sampai.day, tzinfo=z) + timedelta(days=1)


def _tabel(judul: str, kolom: list[tuple[str, str]], baris: list[dict], catatan: str | None = None) -> dict:
    return {"judul": judul, "kolom": [{"key": k, "label": label} for k, label in kolom], "baris": baris,
            "catatan": catatan}


LAPORAN = {
    "kartu-stok": "Kartu stok", "stok-lokasi": "Stok per lokasi", "mendekati-ed": "Mendekati kedaluwarsa",
    "pemakaian": "Pemakaian per kategori per bulan", "rasio": "Rasio reagen terpakai vs tes pasien",
    "kso": "Pemakaian per vendor KSO", "nilai-persediaan": "Nilai persediaan", "opname": "Rekap stok opname",
}


async def laporan(db: AsyncSession, jenis: str, dari: date, sampai: date, barang_id: int | None = None,
                  lokasi_id: int | None = None) -> dict:
    if jenis not in LAPORAN:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Jenis laporan tidak dikenal.")
    t0, t1 = _waktu(dari, sampai)
    judul = f"{LAPORAN[jenis]} {dari:%d-%m-%Y} s.d. {sampai:%d-%m-%Y}"

    if jenis == "kartu-stok":
        if not barang_id:
            raise AturanDilanggar("BARANG_WAJIB", "Pilih barang untuk kartu stok.")
        b = await db.get(InvBarang, barang_id)
        filt = [InvMutasi.barang_id == barang_id] + ([InvMutasi.lokasi_id == lokasi_id] if lokasi_id else [])
        saldo = (await db.execute(select(func.coalesce(func.sum(InvMutasi.qty), 0)).where(
            *filt, InvMutasi.created_at < t0))).scalar()
        rows = (await db.execute(select(InvMutasi, InvBatch.no_lot, InvLokasi.nama, User.nama)
                                 .join(InvBatch, InvBatch.id == InvMutasi.batch_id)
                                 .join(InvLokasi, InvLokasi.id == InvMutasi.lokasi_id)
                                 .outerjoin(User, User.id == InvMutasi.user_id)
                                 .where(*filt, InvMutasi.created_at >= t0, InvMutasi.created_at < t1)
                                 .order_by(InvMutasi.created_at, InvMutasi.id))).all()
        baris = [{"waktu": "", "jenis": "SALDO AWAL", "lot": "", "lokasi": "", "masuk": "", "keluar": "",
                  "saldo": stok.q(saldo), "petugas": "", "keterangan": ""}]
        for m, lot, lk, nama in rows:
            saldo += m.qty
            baris.append({"waktu": m.created_at.astimezone(zona()).strftime("%d-%m-%Y %H:%M"), "jenis": m.jenis,
                          "lot": lot, "lokasi": lk, "masuk": m.qty if m.qty > 0 else "", "keluar": -m.qty if m.qty < 0 else "",
                          "saldo": stok.q(saldo), "petugas": nama or "sistem", "keterangan": m.alasan or ""})
        return _tabel(f"Kartu stok {b.nama} ({b.satuan_pakai}) {dari:%d-%m-%Y} s.d. {sampai:%d-%m-%Y}", [
            ("waktu", "Waktu"), ("jenis", "Jenis"), ("lot", "Lot"), ("lokasi", "Lokasi"), ("masuk", "Masuk"),
            ("keluar", "Keluar"), ("saldo", "Saldo"), ("petugas", "Petugas"), ("keterangan", "Keterangan")], baris)

    if jenis in ("stok-lokasi", "nilai-persediaan"):
        filt = [InvBatch.qty > 0, InvBatch.status.in_(("TERSEDIA", "KARANTINA", "KADALUARSA"))]
        if lokasi_id:
            filt.append(InvBatch.lokasi_id == lokasi_id)
        nilai = InvBatch.qty * func.coalesce(InvBatch.harga_satuan, 0)
        if jenis == "stok-lokasi":
            rows = (await db.execute(select(InvLokasi.nama, InvBarang.kode, InvBarang.nama, InvBarang.satuan_pakai,
                                            InvBatch.status, func.sum(InvBatch.qty), func.sum(nilai))
                                     .join(InvBarang, InvBarang.id == InvBatch.barang_id)
                                     .join(InvLokasi, InvLokasi.id == InvBatch.lokasi_id).where(*filt)
                                     .group_by(InvLokasi.nama, InvBarang.kode, InvBarang.nama, InvBarang.satuan_pakai,
                                               InvBatch.status).order_by(InvLokasi.nama, InvBarang.nama))).all()
            return _tabel(f"Stok per lokasi per {hari_ini():%d-%m-%Y}", [
                ("lokasi", "Lokasi"), ("kode", "Kode"), ("barang", "Barang"), ("status", "Status"), ("qty", "Jumlah"),
                ("satuan", "Satuan"), ("nilai", "Nilai (Rp)")],
                [{"lokasi": a, "kode": k, "barang": n, "satuan": s, "status": st, "qty": q, "nilai": stok.q(v)}
                 for a, k, n, s, st, q, v in rows])
        rows = (await db.execute(select(InvKategori.nama, InvLokasi.nama, func.count(), func.sum(nilai))
                                 .join(InvBarang, InvBarang.id == InvBatch.barang_id)
                                 .join(InvKategori, InvKategori.id == InvBarang.kategori_id)
                                 .join(InvLokasi, InvLokasi.id == InvBatch.lokasi_id).where(*filt)
                                 .group_by(InvKategori.nama, InvLokasi.nama).order_by(InvKategori.nama, InvLokasi.nama))).all()
        baris = [{"kategori": k, "lokasi": lk, "batch": n, "nilai": stok.q(v)} for k, lk, n, v in rows]
        total = sum((x["nilai"] for x in baris), NOL)
        baris.append({"kategori": "TOTAL", "lokasi": "", "batch": sum(x["batch"] for x in baris), "nilai": total})
        return _tabel(f"Nilai persediaan per {hari_ini():%d-%m-%Y}", [
            ("kategori", "Kategori"), ("lokasi", "Lokasi"), ("batch", "Jumlah batch"), ("nilai", "Nilai (Rp)")], baris,
            "Nilai = sisa stok x harga per satuan pakai dari penerimaan terakhir (rata-rata tertimbang per batch).")

    if jenis == "mendekati-ed":
        rows = (await db.execute(select(InvBatch, InvBarang, InvLokasi).join(InvBarang, InvBarang.id == InvBatch.barang_id)
                                 .join(InvLokasi, InvLokasi.id == InvBatch.lokasi_id).where(
            InvBatch.qty > 0, InvBatch.status.in_(("TERSEDIA", "KARANTINA", "KADALUARSA")),
            InvBatch.tgl_expired <= sampai).order_by(InvBatch.tgl_expired))).all()
        hari = hari_ini()
        return _tabel(f"Batch dengan ED sampai {sampai:%d-%m-%Y}", [
            ("ed", "ED"), ("sisa_hari", "Sisa hari"), ("barang", "Barang"), ("lot", "Lot"), ("lokasi", "Lokasi"),
            ("qty", "Sisa"), ("satuan", "Satuan"), ("status", "Status")],
            [{"ed": b.tgl_expired.strftime("%d-%m-%Y"), "sisa_hari": (b.tgl_expired - hari).days, "barang": br.nama,
              "lot": b.no_lot, "lokasi": lk.nama, "qty": b.qty, "satuan": br.satuan_pakai, "status": b.status}
             for b, br, lk in rows])

    if jenis == "pemakaian":
        bln = func.to_char(func.timezone(str(zona()), InvMutasi.created_at), "YYYY-MM")
        rows = (await db.execute(select(bln, InvKategori.nama, InvBarang.nama, InvBarang.satuan_pakai,
                                        -func.sum(InvMutasi.qty), -func.sum(InvMutasi.qty * func.coalesce(InvMutasi.harga_satuan, 0)))
                                 .join(InvBarang, InvBarang.id == InvMutasi.barang_id)
                                 .join(InvKategori, InvKategori.id == InvBarang.kategori_id).where(
            InvMutasi.jenis.in_(JENIS_PAKAI), InvMutasi.created_at >= t0, InvMutasi.created_at < t1)
            .group_by(bln, InvKategori.nama, InvBarang.nama, InvBarang.satuan_pakai)
            .order_by(bln, InvKategori.nama, InvBarang.nama))).all()
        return _tabel(judul, [("bulan", "Bulan"), ("kategori", "Kategori"), ("barang", "Barang"), ("qty", "Jumlah"),
                              ("satuan", "Satuan"), ("nilai", "Nilai (Rp)")],
                      [{"bulan": b, "kategori": k, "barang": n, "satuan": s, "qty": stok.q(q), "nilai": stok.q(v)}
                       for b, k, n, s, q, v in rows])

    if jenis == "rasio":
        return await _rasio(db, t0, t1, judul)

    if jenis == "kso":
        rows = (await db.execute(select(
            InvSupplier.nama, InvBarang.kode, InvBarang.nama, InvBarang.satuan_pakai,
            -func.sum(case((InvMutasi.jenis == "PAKAI_PASIEN", InvMutasi.qty), else_=0)),
            -func.sum(InvMutasi.qty), -func.sum(InvMutasi.qty * func.coalesce(InvMutasi.harga_satuan, 0)))
            .join(InvBarang, InvBarang.id == InvMutasi.barang_id)
            .outerjoin(InvSupplier, InvSupplier.id == InvBarang.supplier_utama_id).where(
            InvBarang.is_kso.is_(True), InvMutasi.jenis.in_(JENIS_PAKAI), InvMutasi.created_at >= t0,
            InvMutasi.created_at < t1)
            .group_by(InvSupplier.nama, InvBarang.kode, InvBarang.nama, InvBarang.satuan_pakai)
            .order_by(InvSupplier.nama, InvBarang.nama))).all()
        return _tabel(judul, [("vendor", "Vendor KSO"), ("kode", "Kode"), ("barang", "Barang"),
                              ("pasien", "Untuk pasien"), ("total", "Total dipakai"), ("satuan", "Satuan"),
                              ("nilai", "Nilai (Rp)")],
                      [{"vendor": v or "-", "kode": k, "barang": n, "satuan": s, "pasien": stok.q(p), "total": stok.q(t),
                        "nilai": stok.q(nv)} for v, k, n, s, p, t, nv in rows],
                      "Total dipakai mencakup QC, kalibrasi, run ulang, dan startup alat.")

    # opname
    rows = (await db.execute(select(InvOpname, InvLokasi.nama, func.count(InvOpnameDetail.id),
                                    func.sum(case((InvOpnameDetail.selisih != 0, 1), else_=0)),
                                    func.sum(InvOpnameDetail.selisih * func.coalesce(InvBatch.harga_satuan, 0)))
                             .join(InvLokasi, InvLokasi.id == InvOpname.lokasi_id)
                             .outerjoin(InvOpnameDetail, InvOpnameDetail.opname_id == InvOpname.id)
                             .outerjoin(InvBatch, InvBatch.id == InvOpnameDetail.batch_id)
                             .where(InvOpname.created_at >= t0, InvOpname.created_at < t1)
                             .group_by(InvOpname.id, InvLokasi.nama).order_by(InvOpname.periode, InvLokasi.nama))).all()
    return _tabel(judul, [("periode", "Periode"), ("lokasi", "Lokasi"), ("status", "Status"), ("baris", "Baris"),
                          ("berselisih", "Berselisih"), ("nilai_selisih", "Nilai selisih (Rp)")],
                  [{"periode": o.periode, "lokasi": lk, "status": o.status, "baris": n, "berselisih": s or 0,
                    "nilai_selisih": stok.q(v or 0)} for o, lk, n, s, v in rows])


async def _rasio(db: AsyncSession, t0: datetime, t1: datetime, judul: str) -> dict:
    """Per aturan PER_PARAMETER: tes pasien (hasil terisi, order tidak batal) dibanding reagen keluar dalam satuan tes.
    Selisih > 10% ditandai."""
    aturan = (await db.execute(select(InvAturanPakai, InvBarang, LabTest).join(
        InvBarang, InvBarang.id == InvAturanPakai.barang_id).join(LabTest, LabTest.id == InvAturanPakai.test_id).where(
        InvAturanPakai.basis == "PER_PARAMETER", InvAturanPakai.aktif.is_(True)).order_by(LabTest.urutan_cetak))).all()
    baris = []
    for a, b, t in aturan:
        pasien = (await db.execute(select(func.count()).select_from(Hasil).join(LabOrder, LabOrder.id == Hasil.order_id)
                                   .where(Hasil.test_id == t.id, Hasil.status != "KOSONG", LabOrder.status != "BATAL",
                                          Hasil.input_at >= t0, Hasil.input_at < t1))).scalar()
        per_jenis = dict((await db.execute(select(InvMutasi.jenis, -func.sum(InvMutasi.qty)).where(
            InvMutasi.barang_id == b.id, InvMutasi.qty < 0, InvMutasi.jenis.not_in(("PINDAH_KELUAR", "RETUR")),
            InvMutasi.created_at >= t0, InvMutasi.created_at < t1).group_by(InvMutasi.jenis))).all())
        def tes(*j, per_jenis=per_jenis, a=a):
            return stok.q(sum((Decimal(per_jenis.get(x) or 0) for x in j), NOL) / a.qty_per_basis)
        keluar = tes(*per_jenis.keys())
        rasio = (keluar / pasien) if pasien else None
        baris.append({"kode": t.kode, "pemeriksaan": t.nama, "barang": b.nama, "tes_pasien": pasien,
                      "untuk_pasien": tes("PAKAI_PASIEN"), "qc": tes("PAKAI_QC"), "rerun": tes("PAKAI_RERUN"),
                      "kalibrasi": tes("PAKAI_KALIBRASI"), "lain": tes("PAKAI_HARIAN_ALAT", "RUSAK", "KADALUARSA",
                                                                       "PENYESUAIAN"),
                      "total_keluar": keluar, "rasio": f"{rasio:.2f}" if rasio is not None else "-",
                      "tanda": "SELISIH > 10%" if rasio is not None and rasio > Decimal("1.10") else ""})
    return _tabel(judul, [("kode", "Kode"), ("pemeriksaan", "Pemeriksaan"), ("barang", "Reagen"),
                          ("tes_pasien", "Tes pasien"), ("untuk_pasien", "Untuk pasien"), ("qc", "QC"),
                          ("rerun", "Run ulang"), ("kalibrasi", "Kalibrasi"), ("lain", "Lain/terbuang"),
                          ("total_keluar", "Total keluar (tes)"), ("rasio", "Rasio"), ("tanda", "Tanda")], baris,
                  "Rasio = total reagen keluar (dalam satuan tes) dibagi tes pasien. Di atas 1,10 ditandai.")
