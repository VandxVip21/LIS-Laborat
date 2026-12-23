"""Service stok: satu-satunya tempat yang mengubah inv_batch.qty dan menulis inv_mutasi (kartu stok).

Aturan:
- Setiap perubahan mengunci baris batch (SELECT ... FOR UPDATE) dan menulis satu baris inv_mutasi per batch.
- Stok tidak pernah negatif. Pemakaian otomatis yang kekurangan stok dicatat di inv_pemakaian_tertunda,
  bukan ditolak, supaya hasil pasien tidak pernah tertahan karena angka stok di sistem.
- Pengeluaran memakai FEFO: vial yang sedang dibuka lebih dulu, lalu ED terdekat.
- Semua fungsi tidak commit; pemanggil yang menentukan batas transaksi.
"""
from dataclasses import dataclass, field
from datetime import timezone, date, datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import exists, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.errors import AturanDilanggar, TidakDitemukan
from lis.core.waktu import hari_ini
from lis.models import InvBatch, InvBuka, InvMutasi, InvPemakaianTertunda

NOL = Decimal(0)
_Q = Decimal("0.001")


def q(x: Decimal | int | str) -> Decimal:
    """Bulatkan ke 3 desimal (presisi kolom qty)."""
    return Decimal(x).quantize(_Q, rounding=ROUND_HALF_UP)


class StokKurang(AturanDilanggar):
    def __init__(self, pesan: str, **ekstra):
        super().__init__("STOK_KURANG", pesan, **ekstra)


@dataclass
class Keluaran:
    mutasi: list[InvMutasi] = field(default_factory=list)
    tertunda: InvPemakaianTertunda | None = None

    @property
    def terpakai(self) -> Decimal:
        return -sum((m.qty for m in self.mutasi), NOL)


async def _kunci(db: AsyncSession, batch_id: int) -> InvBatch:
    b = (await db.execute(select(InvBatch).where(InvBatch.id == batch_id).with_for_update())).scalar_one_or_none()
    if b is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Batch tidak ditemukan.")
    return b


async def _mutasi(db: AsyncSession, b: InvBatch, jenis: str, qty: Decimal, *, ref_tabel: str | None,
                  ref_id: int | None, user_id: int | None, alasan: str | None) -> InvMutasi:
    """Ubah qty batch yang SUDAH terkunci dan tulis satu baris kartu stok."""
    qty = q(qty)
    baru = q(b.qty + qty)
    if baru < 0:
        raise StokKurang(f"Stok batch {b.kode} tinggal {b.qty}, tidak cukup untuk {-qty}.")
    b.qty = baru
    if b.status in ("TERSEDIA", "HABIS"):
        b.status = "HABIS" if baru == 0 else "TERSEDIA"
    m = InvMutasi(batch_id=b.id, barang_id=b.barang_id, lokasi_id=b.lokasi_id, jenis=jenis, qty=qty,
                  saldo_batch_setelah=baru, harga_satuan=b.harga_satuan, ref_tabel=ref_tabel, ref_id=ref_id,
                  user_id=user_id, alasan=(alasan or None) and alasan[:255])
    db.add(m)
    return m


async def tambah(db: AsyncSession, *, barang_id: int, lokasi_id: int, no_lot: str, tgl_expired: date | None,
                 qty: Decimal, jenis: str = "MASUK", harga_satuan: Decimal | None = None, tgl_terima: date | None = None,
                 status: str = "TERSEDIA", penerimaan_detail_id: int | None = None, ref_tabel: str | None = None,
                 ref_id: int | None = None, user_id: int | None = None, alasan: str | None = None) -> InvBatch:
    """Tambah stok ke batch (barang + lokasi + lot); batch dibuat bila belum ada."""
    qty = q(qty)
    if qty <= 0:
        raise AturanDilanggar("QTY_TIDAK_VALID", "Jumlah harus lebih dari nol.")
    no_lot = (no_lot or "").strip() or "-"
    b = (await db.execute(select(InvBatch).where(
        InvBatch.barang_id == barang_id, InvBatch.lokasi_id == lokasi_id, InvBatch.no_lot == no_lot,
    ).with_for_update())).scalar_one_or_none()
    if b is None:
        b = InvBatch(kode=f"TMP{datetime.now(timezone.utc).timestamp():.6f}"[-20:], barang_id=barang_id, lokasi_id=lokasi_id,
                     no_lot=no_lot, tgl_expired=tgl_expired, qty=NOL, harga_satuan=harga_satuan,
                     tgl_terima=tgl_terima or hari_ini(), penerimaan_detail_id=penerimaan_detail_id, status=status)
        db.add(b)
        await db.flush()
        b.kode = f"B{b.id:07d}"
    else:
        if b.tgl_expired != tgl_expired:
            raise AturanDilanggar("ED_BERBEDA", f"Lot {no_lot} di lokasi ini sudah tercatat dengan ED "
                                  f"{b.tgl_expired or '-'}; ED yang sama untuk satu lot wajib sama.")
        aktif = "KARANTINA" if b.status == "KARANTINA" else ("TERSEDIA" if b.status in ("TERSEDIA", "HABIS") else b.status)
        if aktif != status:
            raise AturanDilanggar("STATUS_BATCH_BERBEDA", f"Lot {no_lot} di lokasi ini berstatus {b.status}. "
                                  "Simpan ke lokasi lain atau selesaikan dulu batch tersebut.")
        if harga_satuan is not None:
            lama = b.harga_satuan if b.harga_satuan is not None else harga_satuan
            b.harga_satuan = ((b.qty * lama + qty * harga_satuan) / (b.qty + qty)).quantize(Decimal("0.0001"))
        if tgl_terima:
            b.tgl_terima = tgl_terima
    await _mutasi(db, b, jenis, qty, ref_tabel=ref_tabel, ref_id=ref_id, user_id=user_id, alasan=alasan)
    return b


async def kurangi_batch(db: AsyncSession, batch_id: int, qty: Decimal, jenis: str, *, ref_tabel: str | None = None,
                        ref_id: int | None = None, user_id: int | None = None, alasan: str | None = None,
                        boleh_status: tuple[str, ...] = ("TERSEDIA",)) -> InvMutasi:
    """Keluarkan dari satu batch tertentu (pemakaian manual, pindah, pemusnahan). Galat bila stok kurang."""
    qty = q(qty)
    if qty <= 0:
        raise AturanDilanggar("QTY_TIDAK_VALID", "Jumlah harus lebih dari nol.")
    b = await _kunci(db, batch_id)
    if b.status not in boleh_status:
        raise AturanDilanggar("STATUS_BATCH", f"Batch {b.kode} berstatus {b.status}, tidak bisa dipakai di sini.")
    if b.status == "TERSEDIA" and b.tgl_expired and b.tgl_expired < hari_ini() and jenis.startswith("PAKAI_"):
        raise AturanDilanggar("BATCH_KADALUARSA", f"Batch {b.kode} sudah lewat ED {b.tgl_expired}.")
    if qty > b.qty:
        raise StokKurang(f"Stok batch {b.kode} tinggal {b.qty}, tidak cukup untuk {qty}.")
    return await _mutasi(db, b, jenis, -qty, ref_tabel=ref_tabel, ref_id=ref_id, user_id=user_id, alasan=alasan)


async def sesuaikan_batch(db: AsyncSession, batch_id: int, selisih: Decimal, *, ref_tabel: str, ref_id: int,
                          user_id: int, alasan: str) -> InvMutasi | None:
    """Mutasi PENYESUAIAN (+/-) hasil opname. Bila stok saat ini lebih kecil dari koreksi minus, dipotong sampai nol."""
    selisih = q(selisih)
    if selisih == 0:
        return None
    b = await _kunci(db, batch_id)
    if b.qty + selisih < 0:
        selisih = -b.qty
        if selisih == 0:
            return None
    return await _mutasi(db, b, "PENYESUAIAN", selisih, ref_tabel=ref_tabel, ref_id=ref_id, user_id=user_id,
                         alasan=alasan)


def _urut_fefo():
    vial_aktif = exists().where(InvBuka.batch_id == InvBatch.id, InvBuka.status == "AKTIF",
                                InvBuka.tgl_kadaluarsa_buka >= hari_ini())
    return (vial_aktif.desc(), InvBatch.tgl_expired.asc().nulls_last(), InvBatch.tgl_terima.asc(), InvBatch.id.asc())


async def batch_fefo(db: AsyncSession, barang_id: int, lokasi_ids: list[int] | None, kunci: bool = False) -> list[InvBatch]:
    """Batch yang boleh dipakai, urut FEFO. lokasi_ids None = semua lokasi."""
    stmt = select(InvBatch).where(
        InvBatch.barang_id == barang_id, InvBatch.status == "TERSEDIA", InvBatch.qty > 0,
        (InvBatch.tgl_expired.is_(None)) | (InvBatch.tgl_expired >= hari_ini()),
    ).order_by(*_urut_fefo())
    if lokasi_ids is not None:
        stmt = stmt.where(InvBatch.lokasi_id.in_(lokasi_ids or [-1]))
    if kunci:
        stmt = stmt.with_for_update(of=InvBatch)
    return list((await db.execute(stmt)).scalars())


async def pakai_fefo(db: AsyncSession, *, barang_id: int, qty: Decimal, jenis: str, lokasi_ids: list[int] | None,
                     ref_tabel: str | None = None, ref_id: int | None = None, user_id: int | None = None,
                     alasan: str | None = None, tunda: bool = True) -> Keluaran:
    """Keluarkan qty dengan FEFO dari lokasi yang diizinkan.

    tunda=True: kekurangan dicatat sebagai pemakaian tertunda (pemakaian otomatis pasien/QC).
    tunda=False: kekurangan menggagalkan seluruh pengeluaran (StokKurang)."""
    sisa = q(qty)
    if sisa <= 0:
        raise AturanDilanggar("QTY_TIDAK_VALID", "Jumlah harus lebih dari nol.")
    hasil = Keluaran()
    for b in await batch_fefo(db, barang_id, lokasi_ids, kunci=True):
        if sisa <= 0:
            break
        ambil = min(sisa, b.qty)
        hasil.mutasi.append(await _mutasi(db, b, jenis, -ambil, ref_tabel=ref_tabel, ref_id=ref_id, user_id=user_id,
                                          alasan=alasan))
        sisa = q(sisa - ambil)
    if sisa > 0:
        if not tunda:
            raise StokKurang(f"Stok tidak cukup: kurang {sisa}.", kurang=str(sisa))
        hasil.tertunda = InvPemakaianTertunda(
            barang_id=barang_id, lokasi_id=lokasi_ids[0] if lokasi_ids and len(lokasi_ids) == 1 else None, jenis=jenis,
            qty=sisa, ref_tabel=ref_tabel, ref_id=ref_id,
            alasan=f"Stok sistem tidak cukup{': ' + alasan if alasan else ''}"[:255])
        db.add(hasil.tertunda)
    return hasil


async def selesaikan_tertunda(db: AsyncSession, barang_id: int, user_id: int | None, catatan: str) -> Decimal:
    """Potong pemakaian tertunda barang ini dari stok yang sekarang tersedia (setelah penerimaan).
    Pemakaian tertunda yang belum tertutup penuh tetap TERBUKA dengan sisa qty-nya. Mengembalikan qty terselesaikan."""
    total = NOL
    terbuka = (await db.execute(select(InvPemakaianTertunda).where(
        InvPemakaianTertunda.barang_id == barang_id, InvPemakaianTertunda.status == "TERBUKA",
    ).order_by(InvPemakaianTertunda.created_at, InvPemakaianTertunda.id).with_for_update())).scalars().all()
    for t in terbuka:
        tersedia = sum((b.qty for b in await batch_fefo(db, barang_id, None)), NOL)
        if tersedia <= 0:
            break
        ambil = min(t.qty, tersedia)
        await pakai_fefo(db, barang_id=barang_id, qty=ambil, jenis=t.jenis, lokasi_ids=None,
                         ref_tabel="inv_pemakaian_tertunda", ref_id=t.id, user_id=user_id,
                         alasan=f"Penyelesaian pemakaian tertunda #{t.id}", tunda=False)
        total += ambil
        if ambil >= t.qty:
            t.status, t.selesai_at, t.catatan_selesai = "SELESAI", datetime.now(timezone.utc), catatan[:255]
        else:  # sebagian: qty menjadi sisa yang masih tertunda
            t.qty = q(t.qty - ambil)
            t.catatan_selesai = f"{ambil} sudah dipotong; {catatan}"[:255]
    return total


async def tutup_tertunda(db: AsyncSession, barang_ids: list[int], lokasi_id: int, catatan: str) -> int:
    """Tutup pemakaian tertunda tanpa memotong stok (sudah tercermin di hitungan fisik opname)."""
    if not barang_ids:
        return 0
    r = await db.execute(update(InvPemakaianTertunda).where(
        InvPemakaianTertunda.barang_id.in_(barang_ids), InvPemakaianTertunda.status == "TERBUKA",
        (InvPemakaianTertunda.lokasi_id == lokasi_id) | InvPemakaianTertunda.lokasi_id.is_(None),
    ).values(status="SELESAI", selesai_at=func.now(), catatan_selesai=catatan[:255]))
    return r.rowcount or 0


async def stok_tersedia(db: AsyncSession, barang_id: int, lokasi_ids: list[int] | None = None) -> Decimal:
    return sum((b.qty for b in await batch_fefo(db, barang_id, lokasi_ids)), NOL)
