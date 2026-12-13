"""Pemotongan stok otomatis dari peristiwa LIS: hasil terisi, run ulang alat, tabung diterima, QC dicatat.

Setiap peristiwa yang memotong stok menulis satu baris inv_pemakaian_otomatis dengan kunci unik.
Kunci yang sudah ada berarti peristiwa itu sudah dipotong, jadi pemanggilan ulang tidak memotong dua kali.

Semua fungsi publik dipanggil lewat `aman()`: galat inventory dicatat ke log dan tidak pernah
menggagalkan penyimpanan hasil pasien (docs/12-inventory.md).
"""
import hashlib
import logging
from collections.abc import Awaitable, Callable
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from lis.models import (
    Hasil, InvAturanPakai, InvLokasi, InvLokasiAlat, InvPemakaianOtomatis, LabOrderItem, QcHasil, QcMaterial, Spesimen,
)
from lis.services.inventory import stok

log = logging.getLogger("lis.inventory")


async def aman(db: AsyncSession, kerja: Callable[[], Awaitable[object]]) -> None:
    """Jalankan pemotongan stok di savepoint sendiri; galat dicatat, transaksi pemanggil tetap utuh."""
    try:
        async with db.begin_nested():
            await kerja()
    except Exception:
        log.exception("Pemotongan stok otomatis gagal; hasil tetap tersimpan")


async def lokasi_kerja(db: AsyncSession, alat_id: int | None) -> list[int]:
    """Lokasi sumber pemotongan otomatis: lokasi yang ditautkan ke alat, atau lokasi kerja umum."""
    if alat_id is not None:
        ids = list((await db.execute(select(InvLokasiAlat.lokasi_id).join(
            InvLokasi, InvLokasi.id == InvLokasiAlat.lokasi_id).where(
            InvLokasiAlat.alat_id == alat_id, InvLokasi.aktif.is_(True)))).scalars())
        if ids:
            return ids
    return list((await db.execute(select(InvLokasi.id).where(
        InvLokasi.lokasi_kerja.is_(True), InvLokasi.aktif.is_(True)).order_by(InvLokasi.id))).scalars())


async def _catat_kunci(db: AsyncSession, kunci: str, *, aturan_id: int | None, jenis: str, qty: Decimal,
                       ref_tabel: str, ref_id: int) -> bool:
    """True bila kunci baru tercatat; False bila peristiwa ini sudah pernah diproses."""
    r = await db.execute(insert(InvPemakaianOtomatis).values(
        kunci=kunci[:200], aturan_id=aturan_id, jenis=jenis, qty=qty, ref_tabel=ref_tabel, ref_id=ref_id,
    ).on_conflict_do_nothing(index_elements=["kunci"]).returning(InvPemakaianOtomatis.id))
    return r.scalar_one_or_none() is not None


async def _potong(db: AsyncSession, a: InvAturanPakai, kunci: str, *, jenis: str, ref_tabel: str, ref_id: int,
                  alat_id: int | None, user_id: int | None, alasan: str) -> bool:
    if not await _catat_kunci(db, kunci, aturan_id=a.id, jenis=jenis, qty=a.qty_per_basis, ref_tabel=ref_tabel,
                              ref_id=ref_id):
        return False
    await stok.pakai_fefo(db, barang_id=a.barang_id, qty=a.qty_per_basis, jenis=jenis,
                          lokasi_ids=await lokasi_kerja(db, alat_id), ref_tabel=ref_tabel, ref_id=ref_id,
                          user_id=user_id, alasan=alasan)
    return True


async def _aturan(db: AsyncSession, *basis: str) -> list[InvAturanPakai]:
    return list((await db.execute(select(InvAturanPakai).where(
        InvAturanPakai.aktif.is_(True), InvAturanPakai.basis.in_(basis)).order_by(InvAturanPakai.id))).scalars())


def tanda_run(waktu: list[str], nilai: list[tuple[str, str]]) -> str:
    """Identitas satu run alat untuk satu spesimen: waktu pemeriksaan terakhir dari alat,
    atau sidik semua (kode, nilai) bila alat tidak mengirim waktu."""
    w = sorted(x.strip() for x in waktu if x and x.strip())
    if w:
        return f"W{w[-1]}"
    sidik = "|".join(f"{k}={v}" for k, v in sorted(nilai))
    return "N" + hashlib.sha1(sidik.encode()).hexdigest()[:16]


async def hasil_terisi(db: AsyncSession, h: Hasil, *, user_id: int | None, alat_id: int | None = None,
                       spesimen_id: int | None = None, run: str = "awal", jenis: str = "PAKAI_PASIEN") -> int:
    """Terapkan aturan PER_PARAMETER, PER_PANEL, PER_SAMPEL_ALAT untuk satu baris hasil. Mengembalikan jumlah aturan
    yang memotong stok."""
    item = await db.get(LabOrderItem, h.order_item_id) if h.order_item_id else None
    panel_test = item.test_id if item is not None and item.test_id != h.test_id else None
    sp = spesimen_id or h.spesimen_id
    n = 0
    for a in await _aturan(db, "PER_PARAMETER", "PER_PANEL", "PER_SAMPEL_ALAT"):
        if a.alat_id is not None and a.alat_id != alat_id:
            continue
        if a.basis == "PER_PARAMETER" and a.test_id == h.test_id:
            kunci, ref = f"{jenis}|A{a.id}|H{h.id}|{run}", ("hasil", h.id)
        elif a.basis == "PER_PANEL" and a.test_id is not None and a.test_id == panel_test:
            kunci, ref = f"{jenis}|A{a.id}|OI{h.order_item_id}|{run}", ("lab_order_item", h.order_item_id)
        elif (a.basis == "PER_SAMPEL_ALAT" and alat_id is not None
              and (a.test_id is None or a.test_id in (h.test_id, panel_test))):
            sampel = f"S{sp}" if sp else f"O{h.order_id}"
            kunci, ref = f"{jenis}|A{a.id}|{sampel}|AL{alat_id}|{run}", ("spesimen", sp) if sp else ("lab_order", h.order_id)
        else:
            continue
        n += await _potong(db, a, kunci, jenis=jenis, ref_tabel=ref[0], ref_id=ref[1], alat_id=alat_id,
                           user_id=user_id, alasan=f"Otomatis {a.basis.lower().replace('_', ' ')}")
    return n


async def hasil_dari_alat(db: AsyncSession, h: Hasil, *, alat_id: int, spesimen_id: int | None, run: str,
                          pertama: bool, user_id: int | None) -> int:
    """Hasil yang ditulis alat. Run yang sudah pernah tercatat untuk hasil ini = pesan dikirim ulang, tidak dipotong.
    Run baru pada hasil yang sudah terisi = run ulang nyata, dipotong sebagai PAKAI_RERUN."""
    if not await _catat_kunci(db, f"RUN|H{h.id}|{run}", aturan_id=None, jenis="RUN", qty=Decimal(0),
                              ref_tabel="hasil", ref_id=h.id):
        return 0
    if pertama:
        return await hasil_terisi(db, h, user_id=user_id, alat_id=alat_id, spesimen_id=spesimen_id)
    return await hasil_terisi(db, h, user_id=user_id, alat_id=alat_id, spesimen_id=spesimen_id, run=run,
                              jenis="PAKAI_RERUN")


async def spesimen_terpakai(db: AsyncSession, s: Spesimen, user_id: int | None) -> int:
    """Tabung (aturan PER_SPESIMEN) dipotong sekali per baris spesimen."""
    n = 0
    for a in await _aturan(db, "PER_SPESIMEN"):
        if a.spesimen_tipe_id != s.spesimen_tipe_id:
            continue
        n += await _potong(db, a, f"PAKAI_PASIEN|A{a.id}|SP{s.id}", jenis="PAKAI_PASIEN", ref_tabel="spesimen",
                           ref_id=s.id, alat_id=None, user_id=user_id, alasan="Otomatis per tabung")
    return n


async def qc_dicatat(db: AsyncSession, qh: QcHasil, m: QcMaterial, user_id: int | None) -> int:
    """Satu baris QC: material kontrol (PER_QC_RUN) dan reagen parameter (PER_PARAMETER) sebagai PAKAI_QC."""
    n = 0
    for a in await _aturan(db, "PER_QC_RUN", "PER_PARAMETER"):
        if a.test_id != m.test_id or (a.alat_id is not None and a.alat_id != m.alat_id):
            continue
        n += await _potong(db, a, f"PAKAI_QC|A{a.id}|QC{qh.id}", jenis="PAKAI_QC", ref_tabel="qc_hasil", ref_id=qh.id,
                           alat_id=m.alat_id, user_id=user_id, alasan="Otomatis QC")
    return n


async def simulasi(db: AsyncSession, test_ids: list[int]) -> list[dict]:
    """Uji aturan tanpa memotong stok: 1 order berisi test_ids memotong apa saja.
    Panel diperluas ke anggotanya; alat tiap parameter diambil dari mapping alat (tanpa mapping = manual)."""
    from lis.models import AlatTestMap, InvBarang, LabTest, LabTestPanel

    tes = {t.id: t for t in (await db.execute(select(LabTest).where(LabTest.id.in_(test_ids or [-1])))).scalars()}
    parameter: list[tuple[int, int | None, int | None]] = []  # (test_id, panel_id, spesimen_tipe_id)
    for t in tes.values():
        if t.is_panel:
            for c in (await db.execute(select(LabTestPanel.test_id).where(LabTestPanel.panel_id == t.id))).scalars():
                parameter.append((c, t.id, t.spesimen_tipe_id))
        else:
            parameter.append((t.id, None, t.spesimen_tipe_id))
    kode = {t.id: t.kode for t in (await db.execute(select(LabTest).where(
        LabTest.id.in_([p for p, *_ in parameter] or [-1])))).scalars()}
    peta = {}
    for m in (await db.execute(select(AlatTestMap).order_by(AlatTestMap.alat_id))).scalars():
        peta.setdefault(m.test_id, m.alat_id)
    keluar: dict[int, dict] = {}

    async def tambah(a: InvAturanPakai, dasar: str, alat_id: int | None, kali: int = 1):
        x = keluar.setdefault(a.barang_id, {"barang_id": a.barang_id, "qty": Decimal(0), "dasar": [], "alat_id": alat_id})
        x["qty"] += a.qty_per_basis * kali
        x["dasar"].append(dasar)

    sampel_alat: set[tuple[int, int | None, int]] = set()
    for a in await _aturan(db, "PER_PARAMETER", "PER_PANEL", "PER_SAMPEL_ALAT", "PER_SPESIMEN"):
        if a.basis == "PER_SPESIMEN":
            if a.spesimen_tipe_id in {sp for *_, sp in parameter}:
                await tambah(a, "1 tabung", None)
            continue
        if a.basis == "PER_PANEL":
            if a.test_id in {p for _, p, _ in parameter if p}:
                await tambah(a, "1 panel", None)
            continue
        for tid, panel, sp in parameter:
            alat = peta.get(tid)
            if a.alat_id is not None and a.alat_id != alat:
                continue
            if a.basis == "PER_PARAMETER" and a.test_id == tid:
                await tambah(a, f"parameter {kode.get(tid, tid)}", alat)
            elif (a.basis == "PER_SAMPEL_ALAT" and alat is not None and (a.test_id is None or a.test_id in (tid, panel))
                  and (a.id, sp, alat) not in sampel_alat):
                sampel_alat.add((a.id, sp, alat))
                await tambah(a, "1 sampel di alat", alat)
    barang = {b.id: b for b in (await db.execute(select(InvBarang).where(
        InvBarang.id.in_(list(keluar) or [-1])))).scalars()}
    return [{"barang_id": k, "kode": barang[k].kode, "nama": barang[k].nama, "satuan": barang[k].satuan_pakai,
             "qty": x["qty"], "dasar": ", ".join(x["dasar"]),
             "stok_kerja": await stok.stok_tersedia(db, k, await lokasi_kerja(db, x["alat_id"]))}
            for k, x in keluar.items()]
