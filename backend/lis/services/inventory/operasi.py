"""Transaksi inventory oleh pengguna: buka vial, pemakaian manual, template harian alat, pindah lokasi,
karantina, pemusnahan, dan stok opname. Semua perubahan stok lewat lis.services.inventory.stok. Tidak commit."""
from datetime import timezone, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.errors import AturanDilanggar, TidakDitemukan, TidakValid
from lis.core.waktu import hari_ini
from lis.models import (
    InvBarang, InvBatch, InvBuka, InvLokasi, InvOpname, InvOpnameDetail, InvPemusnahan, InvPemusnahanDetail,
    InvTemplateHarian, User,
)
from lis.services.inventory import stok
from lis.services.inventory.otomatis import lokasi_kerja


async def nomor(db: AsyncSession, awalan: str, tabel: str, kolom: str, tanggal: date | None = None) -> str:
    """Nomor dokumen harian AWALAN-YYYYMMDD-NNN. Kunci advisory mencegah nomor ganda saat bersamaan."""
    t = (tanggal or hari_ini()).strftime("%Y%m%d")
    dasar = f"{awalan}-{t}-"
    await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": dasar})
    n = (await db.execute(text(f"SELECT count(*) FROM {tabel} WHERE {kolom} LIKE :p"), {"p": dasar + "%"})).scalar()
    return f"{dasar}{n + 1:03d}"


async def cari_batch(db: AsyncSession, batch: str | int) -> InvBatch:
    """Batch dari kode label (scan) atau id."""
    teks = str(batch).strip()
    stmt = select(InvBatch).where(InvBatch.kode == teks.upper())
    if teks.isdigit():
        stmt = select(InvBatch).where((InvBatch.kode == teks) | (InvBatch.id == int(teks)))
    b = (await db.execute(stmt)).scalars().first()
    if b is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", f"Batch {teks} tidak ditemukan.")
    return b


# ---------------------------------------------------------------- buka vial
def kadaluarsa_buka(tgl_buka: date, ed_lot: date | None, stabilitas_hari: int | None) -> date:
    """Kedaluwarsa setelah buka = min(ED lot, tanggal buka + masa stabil)."""
    calon = [d for d in (ed_lot, tgl_buka + timedelta(days=stabilitas_hari) if stabilitas_hari else None) if d]
    if not calon:
        raise AturanDilanggar("TANPA_ED", "Barang ini tidak punya ED lot maupun masa stabil setelah dibuka.")
    return min(calon)


async def buka(db: AsyncSession, data, user: User) -> InvBuka:
    b = await cari_batch(db, data.batch)
    barang = await db.get(InvBarang, b.barang_id)
    hari = hari_ini()
    if b.status != "TERSEDIA" or b.qty <= 0:
        raise AturanDilanggar("STATUS_BATCH", f"Batch {b.kode} berstatus {b.status}, tidak bisa dibuka.")
    if b.tgl_expired and b.tgl_expired < hari:
        raise AturanDilanggar("BATCH_KADALUARSA", f"Lot {b.no_lot} sudah lewat ED {b.tgl_expired:%d-%m-%Y}.")
    v = InvBuka(batch_id=b.id, alat_id=data.alat_id, tgl_buka=datetime.now(timezone.utc),
                tgl_kadaluarsa_buka=kadaluarsa_buka(hari, b.tgl_expired, barang.stabilitas_buka_hari),
                qty_awal=data.qty_awal, dibuka_oleh=user.id)
    db.add(v)
    await db.flush()
    await catat_audit(db, user.id, "BUKA_VIAL", "inv_buka", v.id, {"batch": b.kode, "alat_id": data.alat_id})
    return v


async def ubah_status_buka(db: AsyncSession, buka_id: int, status: str, user: User) -> InvBuka:
    v = await db.get(InvBuka, buka_id)
    if v is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Data buka vial tidak ditemukan.")
    if status == "LABEL":
        v.label_dicetak = True
    else:
        if v.status != "AKTIF":
            raise AturanDilanggar("STATUS_VIAL", f"Vial ini sudah {v.status.lower()}.")
        v.status = status
        await catat_audit(db, user.id, "TUTUP_VIAL", "inv_buka", v.id, {"status": status})
    return v


# ---------------------------------------------------------------- pemakaian manual
BOLEH_STATUS = {"RUSAK": ("TERSEDIA", "KARANTINA", "KADALUARSA"), "KADALUARSA": ("TERSEDIA", "KADALUARSA"),
                "RETUR": ("TERSEDIA", "KARANTINA", "KADALUARSA")}


async def pakai_manual(db: AsyncSession, data, user: User) -> list:
    if data.jenis in ("RUSAK", "KADALUARSA", "RETUR") and not (data.alasan or "").strip():
        raise TidakValid("ALASAN_WAJIB", "Tulis alasan (mis. botol pecah, tumpah, dikembalikan ke vendor).")
    alasan = (data.alasan or "").strip() or None
    if data.batch_id:
        m = await stok.kurangi_batch(db, data.batch_id, data.qty, data.jenis, ref_tabel="manual", user_id=user.id,
                                     alasan=alasan, boleh_status=BOLEH_STATUS.get(data.jenis, ("TERSEDIA",)))
        keluar = [m]
    else:
        if not data.barang_id:
            raise TidakValid("BARANG_WAJIB", "Pilih batch atau barang.")
        lokasi = [data.lokasi_id] if data.lokasi_id else await lokasi_kerja(db, data.alat_id)
        keluar = (await stok.pakai_fefo(db, barang_id=data.barang_id, qty=data.qty, jenis=data.jenis, lokasi_ids=lokasi,
                                        ref_tabel="manual", user_id=user.id, alasan=alasan, tunda=False)).mutasi
    await catat_audit(db, user.id, "PAKAI_MANUAL", "inv_mutasi", keluar[0].id if keluar else None,
                      {"jenis": data.jenis, "qty": str(data.qty)})
    return keluar


async def pakai_template(db: AsyncSession, alat_id: int, kegiatan: str, user: User) -> list[dict]:
    """Startup/shutdown/priming/cuci alat: potong semua barang di template. Kekurangan jadi pemakaian tertunda."""
    baris = list((await db.execute(select(InvTemplateHarian).where(
        InvTemplateHarian.alat_id == alat_id, InvTemplateHarian.kegiatan == kegiatan))).scalars())
    if not baris:
        raise AturanDilanggar("TEMPLATE_KOSONG", f"Belum ada template {kegiatan.lower()} untuk alat ini.")
    lokasi = await lokasi_kerja(db, alat_id)
    hasil = []
    for t in baris:
        k = await stok.pakai_fefo(db, barang_id=t.barang_id, qty=t.qty, jenis="PAKAI_HARIAN_ALAT", lokasi_ids=lokasi,
                                  ref_tabel="inv_template_harian", ref_id=t.id, user_id=user.id,
                                  alasan=f"{kegiatan.capitalize()} alat")
        hasil.append({"barang_id": t.barang_id, "qty": t.qty, "terpakai": k.terpakai,
                      "tertunda": k.tertunda.qty if k.tertunda else Decimal(0)})
    await catat_audit(db, user.id, "PAKAI_HARIAN_ALAT", "alat", alat_id, {"kegiatan": kegiatan})
    return hasil


# ---------------------------------------------------------------- pindah dan karantina
async def pindah(db: AsyncSession, data, user: User) -> InvBatch:
    asal = await stok._kunci(db, data.batch_id)
    if asal.lokasi_id == data.lokasi_tujuan_id:
        raise AturanDilanggar("LOKASI_SAMA", "Lokasi tujuan sama dengan lokasi asal.")
    tujuan = await db.get(InvLokasi, data.lokasi_tujuan_id)
    if tujuan is None or not tujuan.aktif:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Lokasi tujuan tidak ditemukan atau nonaktif.")
    status = "KARANTINA" if asal.status == "KARANTINA" else "TERSEDIA"
    alasan = (data.alasan or "").strip() or f"Pindah ke {tujuan.nama}"
    keluar = await stok.kurangi_batch(db, asal.id, data.qty, "PINDAH_KELUAR", ref_tabel="inv_batch", user_id=user.id,
                                      alasan=alasan, boleh_status=("TERSEDIA", "KARANTINA"))
    baru = await stok.tambah(db, barang_id=asal.barang_id, lokasi_id=tujuan.id, no_lot=asal.no_lot,
                             tgl_expired=asal.tgl_expired, qty=data.qty, jenis="PINDAH_MASUK",
                             harga_satuan=asal.harga_satuan, tgl_terima=asal.tgl_terima, status=status,
                             ref_tabel="inv_batch", ref_id=asal.id, user_id=user.id, alasan=alasan)
    await catat_audit(db, user.id, "PINDAH_STOK", "inv_batch", asal.id,
                      {"ke_batch": baru.id, "qty": str(data.qty), "mutasi": keluar.id})
    return baru


async def lepas_karantina(db: AsyncSession, batch_id: int, alasan: str, user: User) -> InvBatch:
    b = await stok._kunci(db, batch_id)
    if b.status != "KARANTINA":
        raise AturanDilanggar("STATUS_BATCH", f"Batch {b.kode} tidak dalam karantina.")
    if b.tgl_expired and b.tgl_expired < hari_ini():
        raise AturanDilanggar("BATCH_KADALUARSA", "Batch sudah lewat ED, tidak bisa dilepas dari karantina.")
    b.status = "TERSEDIA" if b.qty > 0 else "HABIS"
    await catat_audit(db, user.id, "LEPAS_KARANTINA", "inv_batch", b.id, {"alasan": alasan[:200]})
    return b


# ---------------------------------------------------------------- pemusnahan
async def musnahkan(db: AsyncSession, data, user: User) -> InvPemusnahan:
    ba = InvPemusnahan(no_berita_acara=await nomor(db, "BA", "inv_pemusnahan", "no_berita_acara", data.tgl),
                       tgl=data.tgl, saksi=data.saksi.strip(), metode=data.metode.strip(),
                       catatan=(data.catatan or "").strip() or None, dibuat_oleh=user.id)
    db.add(ba)
    await db.flush()
    for it in data.item:
        b = await stok._kunci(db, it.batch_id)
        lewat = b.status == "KADALUARSA" or (b.tgl_expired is not None and b.tgl_expired < data.tgl)
        await stok.kurangi_batch(db, b.id, it.qty, "KADALUARSA" if lewat else "RUSAK", ref_tabel="inv_pemusnahan",
                                 ref_id=ba.id, user_id=user.id, alasan=f"Dimusnahkan ({ba.no_berita_acara}): {it.alasan}",
                                 boleh_status=("TERSEDIA", "KARANTINA", "KADALUARSA"))
        if b.qty == 0:
            b.status = "DIMUSNAHKAN"
        db.add(InvPemusnahanDetail(pemusnahan_id=ba.id, batch_id=b.id, qty=stok.q(it.qty), alasan=it.alasan.strip()))
    await catat_audit(db, user.id, "PEMUSNAHAN", "inv_pemusnahan", ba.id, {"no": ba.no_berita_acara,
                                                                           "jumlah_batch": len(data.item)})
    return ba


# ---------------------------------------------------------------- stok opname
async def opname_buat(db: AsyncSession, data, user: User) -> InvOpname:
    if (await db.execute(select(InvOpname.id).where(InvOpname.periode == data.periode,
                                                    InvOpname.lokasi_id == data.lokasi_id))).first():
        raise AturanDilanggar("OPNAME_ADA", f"Opname {data.periode} untuk lokasi ini sudah dibuat.")
    o = InvOpname(periode=data.periode, lokasi_id=data.lokasi_id, dibuat_oleh=user.id)
    db.add(o)
    await db.flush()
    batch = (await db.execute(select(InvBatch).where(
        InvBatch.lokasi_id == data.lokasi_id, InvBatch.status.in_(("TERSEDIA", "KARANTINA", "KADALUARSA")),
        InvBatch.qty > 0).order_by(InvBatch.barang_id, InvBatch.tgl_expired))).scalars()
    for b in batch:
        db.add(InvOpnameDetail(opname_id=o.id, batch_id=b.id, qty_sistem=b.qty))
    await catat_audit(db, user.id, "OPNAME_BUAT", "inv_opname", o.id, {"periode": data.periode})
    return o


async def _opname(db: AsyncSession, id: int, status: tuple[str, ...]) -> InvOpname:
    o = (await db.execute(select(InvOpname).where(InvOpname.id == id).with_for_update())).scalar_one_or_none()
    if o is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Opname tidak ditemukan.")
    if o.status not in status:
        raise AturanDilanggar("STATUS_OPNAME", f"Opname ini sudah {o.status.lower()}.")
    return o


async def opname_isi(db: AsyncSession, id: int, isian: list, user: User, ajukan: bool) -> InvOpname:
    o = await _opname(db, id, ("DRAFT", "DIHITUNG"))
    detail = {d.id: d for d in (await db.execute(select(InvOpnameDetail).where(
        InvOpnameDetail.opname_id == o.id))).scalars()}
    for x in isian:
        d = detail.get(x.detail_id)
        if d is None:
            raise TidakDitemukan("TIDAK_DITEMUKAN", "Baris opname bukan milik lembar ini.")
        d.qty_fisik, d.selisih = stok.q(x.qty_fisik), stok.q(x.qty_fisik - d.qty_sistem)
        d.alasan = (x.alasan or "").strip() or None
    if ajukan:
        kosong = [d for d in detail.values() if d.qty_fisik is None]
        if kosong:
            raise AturanDilanggar("OPNAME_BELUM_LENGKAP", f"{len(kosong)} baris belum diisi jumlah fisiknya.")
        tanpa = [d for d in detail.values() if d.selisih and not d.alasan]
        if tanpa:
            raise AturanDilanggar("ALASAN_SELISIH", f"{len(tanpa)} baris berselisih belum diberi alasan.",
                                  detail_id=[d.id for d in tanpa])
        o.status, o.dihitung_at = "DIHITUNG", datetime.now(timezone.utc)
        await catat_audit(db, user.id, "OPNAME_DIHITUNG", "inv_opname", o.id, {"periode": o.periode})
    return o


async def opname_setujui(db: AsyncSession, id: int, user: User) -> InvOpname:
    o = await _opname(db, id, ("DIHITUNG",))
    detail = list((await db.execute(select(InvOpnameDetail).where(InvOpnameDetail.opname_id == o.id))).scalars())
    barang = set()
    for d in detail:
        if d.selisih:
            await stok.sesuaikan_batch(db, d.batch_id, d.selisih, ref_tabel="inv_opname", ref_id=o.id, user_id=user.id,
                                       alasan=f"Opname {o.periode}: {d.alasan}")
        barang.add((await db.get(InvBatch, d.batch_id)).barang_id)
    ditutup = await stok.tutup_tertunda(db, sorted(barang), o.lokasi_id, f"Ditutup oleh opname {o.periode}")
    o.status, o.approved_by, o.approved_at = "DISETUJUI", user.id, datetime.now(timezone.utc)
    await catat_audit(db, user.id, "OPNAME_DISETUJUI", "inv_opname", o.id,
                      {"periode": o.periode, "tertunda_ditutup": ditutup})
    return o


# ---------------------------------------------------------------- penjadwal harian
async def tandai_kadaluarsa(db: AsyncSession, tanggal: date | None = None) -> dict:
    """Batch lewat ED -> KADALUARSA (stok tetap tercatat sampai dimusnahkan); vial lewat masa stabil -> KADALUARSA."""
    hari = tanggal or hari_ini()
    batch = (await db.execute(InvBatch.__table__.update().where(
        InvBatch.status == "TERSEDIA", InvBatch.tgl_expired < hari).values(status="KADALUARSA"))).rowcount
    vial = (await db.execute(InvBuka.__table__.update().where(
        InvBuka.status == "AKTIF", InvBuka.tgl_kadaluarsa_buka < hari).values(status="KADALUARSA"))).rowcount
    return {"batch_kadaluarsa": batch or 0, "vial_kadaluarsa": vial or 0}


async def jumlah_batch(db: AsyncSession, status: str) -> int:
    return (await db.execute(select(func.count()).where(InvBatch.status == status))).scalar()
