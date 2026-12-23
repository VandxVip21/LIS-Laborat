"""Pengadaan: saran pemesanan, permintaan/amprahan, dan penerimaan barang. Tidak commit."""
import math
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.errors import AturanDilanggar, TidakDitemukan, TidakValid
from lis.models import (
    InvBarang, InvKategori, InvMutasi, InvPenerimaan, InvPenerimaanDetail, InvPermintaan, InvPermintaanDetail,
    InvSupplier, User,
)
from lis.models.inventory import JENIS_PAKAI
from lis.services.inventory import stok
from lis.services.inventory.operasi import nomor

CADANGAN_HARI = 14
RENTANG_SUHU = {"DINGIN": (Decimal(2), Decimal(8)), "BEKU": (Decimal(-90), Decimal(-15))}


# ---------------------------------------------------------------- saran pemesanan
async def saran(db: AsyncSession, hari: int = 90) -> list[dict]:
    """Rata-rata pemakaian per hari (90 hari terakhir) x (lead time + 14 hari cadangan) - stok tersedia.
    Tidak pernah kurang dari kekurangan terhadap stok minimum. Hasil dalam satuan pakai dan satuan beli."""
    sejak = datetime.now(timezone.utc) - timedelta(days=hari)
    pakai = dict((await db.execute(select(InvMutasi.barang_id, -func.sum(InvMutasi.qty)).where(
        InvMutasi.jenis.in_(JENIS_PAKAI), InvMutasi.created_at >= sejak).group_by(InvMutasi.barang_id))).all())
    hasil = []
    for b in (await db.execute(select(InvBarang).where(InvBarang.aktif.is_(True)).order_by(InvBarang.nama))).scalars():
        per_hari = Decimal(pakai.get(b.id) or 0) / hari
        tersedia = await stok.stok_tersedia(db, b.id)
        kebutuhan = per_hari * (b.lead_time_hari + CADANGAN_HARI)
        kurang = max(kebutuhan - tersedia, b.stok_minimum - tersedia, Decimal(0))
        if kurang <= 0:
            continue
        beli = math.ceil(kurang / b.isi_per_satuan_beli)
        hasil.append({"barang_id": b.id, "kode": b.kode, "nama": b.nama, "supplier_id": b.supplier_utama_id,
                      "satuan_beli": b.satuan_beli, "satuan_pakai": b.satuan_pakai,
                      "pakai_per_hari": stok.q(per_hari), "tersedia": tersedia, "stok_minimum": b.stok_minimum,
                      "kebutuhan": stok.q(kebutuhan), "saran_pakai": stok.q(kurang), "saran_beli": Decimal(beli)})
    return hasil


# ---------------------------------------------------------------- permintaan
async def _permintaan(db: AsyncSession, id: int, *status: str) -> InvPermintaan:
    p = (await db.execute(select(InvPermintaan).where(InvPermintaan.id == id).with_for_update())).scalar_one_or_none()
    if p is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Permintaan tidak ditemukan.")
    if status and p.status not in status:
        raise AturanDilanggar("STATUS_PERMINTAAN", f"Permintaan {p.no_permintaan} sudah {p.status.lower()}.")
    return p


async def permintaan_simpan(db: AsyncSession, data, user: User, id: int | None = None) -> InvPermintaan:
    if await db.get(InvSupplier, data.tujuan_supplier_id) is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Tujuan permintaan tidak ditemukan.")
    if id is None:
        p = InvPermintaan(no_permintaan=await nomor(db, "PM", "inv_permintaan", "no_permintaan"),
                          tujuan_supplier_id=data.tujuan_supplier_id, dibuat_oleh=user.id)
        db.add(p)
        await db.flush()
    else:
        p = await _permintaan(db, id, "DRAFT")
        p.tujuan_supplier_id = data.tujuan_supplier_id
        await db.execute(delete(InvPermintaanDetail).where(InvPermintaanDetail.permintaan_id == p.id))
    p.catatan = (data.catatan or "").strip() or None
    for it in data.item:
        db.add(InvPermintaanDetail(permintaan_id=p.id, barang_id=it.barang_id, qty_minta=stok.q(it.qty_minta),
                                   alasan=(it.alasan or "").strip() or None))
    await catat_audit(db, user.id, "PERMINTAAN_SIMPAN", "inv_permintaan", p.id, {"no": p.no_permintaan})
    return p


async def permintaan_aksi(db: AsyncSession, id: int, aksi: str, user: User, *, alasan: str | None = None,
                          qty_disetujui: dict[int, Decimal] | None = None) -> InvPermintaan:
    sekarang = datetime.now(timezone.utc)
    if aksi == "ajukan":
        p = await _permintaan(db, id, "DRAFT")
        p.status, p.diajukan_at = "DIAJUKAN", sekarang
    elif aksi == "setujui":
        p = await _permintaan(db, id, "DIAJUKAN")
        for d in (await db.execute(select(InvPermintaanDetail).where(
                InvPermintaanDetail.permintaan_id == p.id))).scalars():
            v = (qty_disetujui or {}).get(d.id)
            d.qty_disetujui = stok.q(v) if v is not None else d.qty_minta
        p.status, p.approved_by, p.approved_at = "DISETUJUI", user.id, sekarang
    elif aksi == "tolak":
        p = await _permintaan(db, id, "DIAJUKAN", "DISETUJUI")
        if not (alasan or "").strip():
            raise TidakValid("ALASAN_WAJIB", "Tulis alasan penolakan.")
        p.status, p.alasan_tolak, p.approved_by, p.approved_at = "DITOLAK", alasan.strip(), user.id, sekarang
    elif aksi == "kirim":
        p = await _permintaan(db, id, "DISETUJUI")
        p.status, p.dikirim_oleh, p.dikirim_at = "DIKIRIM", user.id, sekarang
    else:
        raise TidakValid("AKSI_TIDAK_DIKENAL", "Aksi tidak dikenal.")
    await catat_audit(db, user.id, f"PERMINTAAN_{aksi.upper()}", "inv_permintaan", p.id, {"no": p.no_permintaan})
    return p


# ---------------------------------------------------------------- penerimaan
async def _cek_item(db: AsyncSession, it, suhu_terima: Decimal | None) -> tuple[str, str | None, InvBarang]:
    """Hasil cek satu baris. Gagal cek tidak boleh berstatus DITERIMA: otomatis KARANTINA kecuali dipilih DITOLAK."""
    b = await db.get(InvBarang, it.barang_id)
    if b is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Barang tidak ditemukan.")
    if b.perlu_lot and (not (it.no_lot or "").strip() or it.tgl_expired is None):
        raise TidakValid("LOT_WAJIB", f"{b.nama}: nomor lot dan tanggal kedaluwarsa wajib diisi.")
    kat = await db.get(InvKategori, b.kategori_id)
    gagal = []
    if not it.kondisi_ok:
        gagal.append("kondisi fisik tidak baik")
    if kat.wajib_coa and not it.coa_ada:
        gagal.append("COA tidak ada")
    if b.suhu_simpan in RENTANG_SUHU:
        lo, hi = RENTANG_SUHU[b.suhu_simpan]
        if suhu_terima is None:
            gagal.append("suhu saat terima tidak dicatat")
        elif not lo <= suhu_terima <= hi:
            gagal.append(f"suhu terima {suhu_terima} °C di luar {lo} s.d. {hi} °C")
    hasil, alasan = it.hasil_cek, (it.alasan or "").strip() or None
    if gagal and hasil == "DITERIMA":
        hasil = "KARANTINA"
    if gagal:
        alasan = "; ".join(filter(None, [alasan, *gagal]))
    if hasil != "DITERIMA" and not alasan:
        raise TidakValid("ALASAN_WAJIB", f"{b.nama}: tulis alasan karantina/penolakan.")
    return hasil, alasan, b


async def _penerimaan(db: AsyncSession, id: int) -> InvPenerimaan:
    p = (await db.execute(select(InvPenerimaan).where(InvPenerimaan.id == id).with_for_update())).scalar_one_or_none()
    if p is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Penerimaan tidak ditemukan.")
    if p.status != "DRAFT":
        raise AturanDilanggar("PENERIMAAN_SELESAI", f"Penerimaan {p.no_penerimaan} sudah selesai.")
    return p


async def penerimaan_simpan(db: AsyncSession, data, user: User, id: int | None = None) -> InvPenerimaan:
    if data.permintaan_id:
        await _permintaan(db, data.permintaan_id, "DISETUJUI", "DIKIRIM")
    if id is None:
        p = InvPenerimaan(no_penerimaan=await nomor(db, "TR", "inv_penerimaan", "no_penerimaan", data.tgl_terima),
                          supplier_id=data.supplier_id, tgl_terima=data.tgl_terima, diterima_oleh=user.id)
        db.add(p)
        await db.flush()
    else:
        p = await _penerimaan(db, id)
        await db.execute(delete(InvPenerimaanDetail).where(InvPenerimaanDetail.penerimaan_id == p.id))
    for k in ("supplier_id", "permintaan_id", "no_surat_jalan", "no_faktur", "tgl_terima", "suhu_saat_terima", "catatan"):
        setattr(p, k, getattr(data, k))
    for it in data.item:
        hasil, alasan, b = await _cek_item(db, it, data.suhu_saat_terima)
        db.add(InvPenerimaanDetail(
            penerimaan_id=p.id, barang_id=b.id, no_lot=(it.no_lot or "").strip() or "-", tgl_expired=it.tgl_expired,
            qty_beli=stok.q(it.qty_beli), qty_pakai=stok.q(it.qty_beli * b.isi_per_satuan_beli),
            harga_satuan_beli=it.harga_satuan_beli, kondisi_ok=it.kondisi_ok, coa_ada=it.coa_ada,
            lokasi_id=it.lokasi_id, hasil_cek=hasil, alasan=alasan))
    await catat_audit(db, user.id, "PENERIMAAN_SIMPAN", "inv_penerimaan", p.id, {"no": p.no_penerimaan})
    return p


async def penerimaan_selesai(db: AsyncSession, id: int, user: User) -> InvPenerimaan:
    """Bukukan penerimaan: batch masuk (TERSEDIA atau KARANTINA), harga terakhir diperbarui,
    pemakaian tertunda barang yang diterima diselesaikan, permintaan terkait ditandai DITERIMA."""
    p = await _penerimaan(db, id)
    detail = list((await db.execute(select(InvPenerimaanDetail).where(
        InvPenerimaanDetail.penerimaan_id == p.id).order_by(InvPenerimaanDetail.id))).scalars())
    if not detail:
        raise AturanDilanggar("PENERIMAAN_KOSONG", "Penerimaan belum berisi barang.")
    diterima = set()
    for d in detail:
        if d.hasil_cek == "DITOLAK":
            continue
        b = await db.get(InvBarang, d.barang_id)
        harga = (d.harga_satuan_beli / b.isi_per_satuan_beli).quantize(Decimal("0.0001")) \
            if d.harga_satuan_beli is not None else None
        batch = await stok.tambah(
            db, barang_id=d.barang_id, lokasi_id=d.lokasi_id, no_lot=d.no_lot, tgl_expired=d.tgl_expired,
            qty=d.qty_pakai, jenis="MASUK", harga_satuan=harga, tgl_terima=p.tgl_terima,
            status="TERSEDIA" if d.hasil_cek == "DITERIMA" else "KARANTINA", penerimaan_detail_id=d.id,
            ref_tabel="inv_penerimaan", ref_id=p.id, user_id=user.id,
            alasan=f"Penerimaan {p.no_penerimaan}" + (f" (karantina: {d.alasan})" if d.hasil_cek == "KARANTINA" else ""))
        d.batch_id = batch.id
        if d.harga_satuan_beli is not None:
            b.harga_terakhir = d.harga_satuan_beli
        if d.hasil_cek == "DITERIMA":
            diterima.add(d.barang_id)
    for barang_id in sorted(diterima):
        await stok.selesaikan_tertunda(db, barang_id, user.id, f"Diselesaikan oleh penerimaan {p.no_penerimaan}")
    if p.permintaan_id:
        pm = await _permintaan(db, p.permintaan_id, "DISETUJUI", "DIKIRIM")
        pm.status = "DITERIMA"
    p.status, p.selesai_at = "SELESAI", datetime.now(timezone.utc)
    await catat_audit(db, user.id, "PENERIMAAN_SELESAI", "inv_penerimaan", p.id,
                      {"no": p.no_penerimaan, "baris": len(detail)})
    return p
