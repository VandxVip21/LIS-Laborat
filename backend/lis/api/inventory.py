"""API inventory laboratorium (docs/12-inventory.md).

Hak akses:
- ANALIS (dan KOORDINATOR, yang mewarisi ANALIS): lihat stok, buka vial, pemakaian manual, pindah, log suhu, hitung opname.
- KOORDINATOR: + master, permintaan, persetujuan opname, pemusnahan, lepas karantina, laporan.
- LOGISTIK: penerimaan, proses (kirim) permintaan, pindah, laporan nilai persediaan.
ADMIN boleh semuanya untuk keperluan penyiapan sistem.
"""
import io
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.api.master import Entitas, _pasang
from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran, peran_boleh
from lis.core.db import get_db
from lis.core.errors import Ditolak, TidakDitemukan
from lis.core.waktu import hari_ini, zona
from lis.models import (
    Alat, InvAturanPakai, InvBarang, InvBatch, InvBuka, InvKategori, InvLogSuhu, InvLokasi, InvLokasiAlat, InvMutasi,
    InvOpname, InvOpnameDetail, InvPemakaianTertunda, InvPemusnahan, InvPemusnahanDetail, InvPenerimaan,
    InvPenerimaanDetail, InvPermintaan, InvPermintaanDetail, InvSupplier, InvTemplateHarian, User,
)
from lis.schemas import inventory as sk
from lis.services.inventory import operasi, otomatis, pantau, pengadaan

router = APIRouter(prefix="/inventory", tags=["inventory"])
baca = butuh_peran("ADMIN", "ANALIS", "LOGISTIK")
analis = butuh_peran("ADMIN", "ANALIS")
kepala = butuh_peran("ADMIN", "KOORDINATOR")
gudang = butuh_peran("ADMIN", "KOORDINATOR", "LOGISTIK")
pemindah = butuh_peran("ADMIN", "ANALIS", "LOGISTIK")

# ---------------------------------------------------------------- master (CRUD standar)
master = APIRouter(prefix="/master")
for _e in [
    Entitas("barang", InvBarang, sk.BarangBaca, sk.BarangTulis, ("kode", "nama", "merk"), ("nama",)),
    Entitas("kategori", InvKategori, sk.KategoriBaca, sk.KategoriTulis, ("kode", "nama"), ("id",)),
    Entitas("lokasi", InvLokasi, sk.LokasiBaca, sk.LokasiTulis, ("kode", "nama"), ("nama",)),
    Entitas("supplier", InvSupplier, sk.SupplierBaca, sk.SupplierTulis, ("nama",), ("nama",)),
    Entitas("aturan-pakai", InvAturanPakai, sk.AturanBaca, sk.AturanTulis, ("catatan", "basis"), ("barang_id", "id")),
    Entitas("template-harian", InvTemplateHarian, sk.TemplateBaca, sk.TemplateTulis, ("kegiatan",), ("alat_id", "kegiatan")),
]:
    _pasang(_e, master, kepala, "inv_")


@master.get("/lokasi/{id}/alat", response_model=list[int])
async def alat_lokasi(id: int, db: AsyncSession = Depends(get_db), _=Depends(baca)):
    return list((await db.execute(select(InvLokasiAlat.alat_id).where(InvLokasiAlat.lokasi_id == id))).scalars())


@master.put("/lokasi/{id}/alat", response_model=list[int])
async def ubah_alat_lokasi(id: int, alat_ids: list[int], db: AsyncSession = Depends(get_db), u: User = Depends(kepala)):
    if await db.get(InvLokasi, id) is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Lokasi tidak ditemukan.")
    await db.execute(delete(InvLokasiAlat).where(InvLokasiAlat.lokasi_id == id))
    for a in sorted(set(alat_ids)):
        db.add(InvLokasiAlat(lokasi_id=id, alat_id=a))
    await catat_audit(db, u.id, "UBAH_MASTER", "inv_lokasi_alat", id, {"alat_ids": sorted(set(alat_ids))})
    await db.commit()
    return sorted(set(alat_ids))


router.include_router(master)


@router.post("/aturan/simulasi")
async def simulasi(data: sk.Simulasi, db: AsyncSession = Depends(get_db), _=Depends(baca)):
    return await otomatis.simulasi(db, data.test_ids)


# ---------------------------------------------------------------- dashboard dan stok
@router.get("/dashboard")
async def dashboard(db: AsyncSession = Depends(get_db), _=Depends(baca)):
    return await pantau.dashboard(db)


@router.get("/peringatan")
async def peringatan(db: AsyncSession = Depends(get_db), _=Depends(baca)):
    return await pantau.ringkas_peringatan(db)


def _batch(b: InvBatch, br: InvBarang, lk: InvLokasi, kat: InvKategori | None = None) -> dict:
    hari = hari_ini()
    return {"id": b.id, "kode": b.kode, "barang_id": br.id, "barang_kode": br.kode, "barang": br.nama,
            "kategori": kat.kode if kat else None, "satuan": br.satuan_pakai, "lokasi_id": lk.id, "lokasi": lk.nama,
            "no_lot": b.no_lot, "tgl_expired": b.tgl_expired, "qty": b.qty, "harga_satuan": b.harga_satuan,
            "status": b.status, "tgl_terima": b.tgl_terima,
            "sisa_hari": (b.tgl_expired - hari).days if b.tgl_expired else None, "is_kso": br.is_kso}


@router.get("/stok")
async def daftar_stok(q: str | None = None, lokasi_id: int | None = None, kategori_id: int | None = None,
                      status: str | None = None, semua: bool = False, db: AsyncSession = Depends(get_db),
                      _=Depends(baca)):
    """Batch per barang per lokasi. Default hanya batch yang masih ada isinya."""
    stmt = (select(InvBatch, InvBarang, InvLokasi, InvKategori).join(InvBarang, InvBarang.id == InvBatch.barang_id)
            .join(InvLokasi, InvLokasi.id == InvBatch.lokasi_id).join(InvKategori, InvKategori.id == InvBarang.kategori_id)
            .order_by(InvBarang.nama, InvBatch.tgl_expired.asc().nulls_last(), InvBatch.id))
    if not semua:
        stmt = stmt.where(InvBatch.qty > 0)
    if q:
        stmt = stmt.where(or_(InvBarang.nama.ilike(f"%{q}%"), InvBarang.kode.ilike(f"%{q}%"),
                              InvBatch.no_lot.ilike(f"%{q}%"), InvBatch.kode == q.strip().upper()))
    if lokasi_id:
        stmt = stmt.where(InvBatch.lokasi_id == lokasi_id)
    if kategori_id:
        stmt = stmt.where(InvBarang.kategori_id == kategori_id)
    if status:
        stmt = stmt.where(InvBatch.status == status)
    batch = [_batch(b, br, lk, kat) for b, br, lk, kat in (await db.execute(stmt.limit(2000))).all()]
    ids = [x["id"] for x in batch]
    vial = {}
    if ids:
        for v in (await db.execute(select(InvBuka).where(InvBuka.batch_id.in_(ids), InvBuka.status == "AKTIF"))).scalars():
            vial.setdefault(v.batch_id, []).append({"id": v.id, "tgl_kadaluarsa_buka": v.tgl_kadaluarsa_buka})
    for x in batch:
        x["vial_aktif"] = vial.get(x["id"], [])
    barang = {b.id: b for b in (await db.execute(select(InvBarang).where(InvBarang.aktif.is_(True)))).scalars()}
    tersedia = await pantau._stok_tersedia_semua(db)
    ringkas = [{"barang_id": b.id, "kode": b.kode, "nama": b.nama, "satuan": b.satuan_pakai, "minimum": b.stok_minimum,
                "tersedia": tersedia.get(b.id, Decimal(0))} for b in sorted(barang.values(), key=lambda x: x.nama)]
    return {"batch": batch, "barang": ringkas}


@router.get("/batch/{kode}")
async def ambil_batch(kode: str, db: AsyncSession = Depends(get_db), _=Depends(baca)):
    b = await operasi.cari_batch(db, kode)
    br, lk = await db.get(InvBarang, b.barang_id), await db.get(InvLokasi, b.lokasi_id)
    return {**_batch(b, br, lk), "stabilitas_buka_hari": br.stabilitas_buka_hari, "alat_id": br.alat_id}


@router.get("/mutasi")
async def daftar_mutasi(batch_id: int | None = None, barang_id: int | None = None, batas: int = Query(100, le=1000),
                        db: AsyncSession = Depends(get_db), _=Depends(baca)):
    stmt = (select(InvMutasi, User.nama).outerjoin(User, User.id == InvMutasi.user_id)
            .order_by(InvMutasi.created_at.desc(), InvMutasi.id.desc()).limit(batas))
    if batch_id:
        stmt = stmt.where(InvMutasi.batch_id == batch_id)
    if barang_id:
        stmt = stmt.where(InvMutasi.barang_id == barang_id)
    return [{"id": m.id, "batch_id": m.batch_id, "jenis": m.jenis, "qty": m.qty, "saldo": m.saldo_batch_setelah,
             "alasan": m.alasan, "ref_tabel": m.ref_tabel, "ref_id": m.ref_id, "petugas": nama or "sistem",
             "waktu": m.created_at} for m, nama in (await db.execute(stmt)).all()]


@router.post("/batch/{id}/lepas-karantina")
async def lepas_karantina(id: int, data: sk.Alasan, db: AsyncSession = Depends(get_db), u: User = Depends(kepala)):
    b = await operasi.lepas_karantina(db, id, data.alasan, u)
    await db.commit()
    return {"id": b.id, "status": b.status}


@router.get("/tertunda")
async def daftar_tertunda(status: str = "TERBUKA", db: AsyncSession = Depends(get_db), _=Depends(baca)):
    rows = (await db.execute(select(InvPemakaianTertunda, InvBarang).join(
        InvBarang, InvBarang.id == InvPemakaianTertunda.barang_id).where(InvPemakaianTertunda.status == status)
        .order_by(InvPemakaianTertunda.created_at.desc()).limit(500))).all()
    return [{"id": t.id, "barang": b.nama, "satuan": b.satuan_pakai, "qty": t.qty, "jenis": t.jenis,
             "ref_tabel": t.ref_tabel, "ref_id": t.ref_id, "alasan": t.alasan, "created_at": t.created_at,
             "catatan_selesai": t.catatan_selesai} for t, b in rows]


# ---------------------------------------------------------------- buka vial
async def _buka(db: AsyncSession, v: InvBuka) -> dict:
    b = await db.get(InvBatch, v.batch_id)
    br = await db.get(InvBarang, b.barang_id)
    alat = await db.get(Alat, v.alat_id) if v.alat_id else None
    oleh = await db.get(User, v.dibuka_oleh)
    return {"id": v.id, "batch_id": b.id, "batch_kode": b.kode, "barang": br.nama, "no_lot": b.no_lot,
            "tgl_expired": b.tgl_expired, "tgl_buka": v.tgl_buka, "tgl_kadaluarsa_buka": v.tgl_kadaluarsa_buka,
            "sisa_hari": (v.tgl_kadaluarsa_buka - hari_ini()).days, "alat": alat.nama if alat else None,
            "dibuka_oleh": oleh.nama if oleh else None, "status": v.status, "label_dicetak": v.label_dicetak,
            "qty_awal": v.qty_awal, "satuan": br.satuan_pakai}


@router.get("/buka")
async def daftar_buka(status: str = "AKTIF", db: AsyncSession = Depends(get_db), _=Depends(baca)):
    vs = (await db.execute(select(InvBuka).where(InvBuka.status == status)
                           .order_by(InvBuka.tgl_kadaluarsa_buka, InvBuka.id).limit(500))).scalars()
    return [await _buka(db, v) for v in vs]


@router.get("/buka/{id}")
async def ambil_buka(id: int, db: AsyncSession = Depends(get_db), _=Depends(baca)):
    v = await db.get(InvBuka, id)
    if v is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Data buka vial tidak ditemukan.")
    return await _buka(db, v)


@router.post("/buka", status_code=201)
async def buka(data: sk.Buka, db: AsyncSession = Depends(get_db), u: User = Depends(analis)):
    v = await operasi.buka(db, data, u)
    await db.commit()
    return await _buka(db, v)


@router.post("/buka/{id}/{aksi}")
async def aksi_buka(id: int, aksi: str, db: AsyncSession = Depends(get_db), u: User = Depends(analis)):
    status = {"label": "LABEL", "habis": "HABIS"}.get(aksi)
    if status is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Aksi tidak dikenal.")
    v = await operasi.ubah_status_buka(db, id, status, u)
    await db.commit()
    return await _buka(db, v)


# ---------------------------------------------------------------- pemakaian manual dan pindah
@router.post("/pakai")
async def pakai(data: sk.PakaiManual, db: AsyncSession = Depends(get_db), u: User = Depends(analis)):
    keluar = await operasi.pakai_manual(db, data, u)
    await db.commit()
    return [{"batch_id": m.batch_id, "qty": m.qty, "saldo": m.saldo_batch_setelah} for m in keluar]


@router.post("/pakai/template")
async def pakai_template(data: sk.PakaiTemplate, db: AsyncSession = Depends(get_db), u: User = Depends(analis)):
    hasil = await operasi.pakai_template(db, data.alat_id, data.kegiatan, u)
    await db.commit()
    return hasil


@router.post("/pindah")
async def pindah(data: sk.Pindah, db: AsyncSession = Depends(get_db), u: User = Depends(pemindah)):
    b = await operasi.pindah(db, data, u)
    await db.commit()
    return {"batch_id": b.id, "kode": b.kode, "qty": b.qty}


# ---------------------------------------------------------------- permintaan
@router.get("/saran")
async def saran(db: AsyncSession = Depends(get_db), _=Depends(kepala)):
    return await pengadaan.saran(db)


async def _permintaan(db: AsyncSession, p: InvPermintaan) -> dict:
    sup = await db.get(InvSupplier, p.tujuan_supplier_id)
    nama = {u.id: u.nama for u in (await db.execute(select(User).where(
        User.id.in_([x for x in (p.dibuat_oleh, p.approved_by, p.dikirim_oleh) if x])))).scalars()}
    item = (await db.execute(select(InvPermintaanDetail, InvBarang).join(
        InvBarang, InvBarang.id == InvPermintaanDetail.barang_id).where(
        InvPermintaanDetail.permintaan_id == p.id).order_by(InvPermintaanDetail.id))).all()
    return {"id": p.id, "no_permintaan": p.no_permintaan, "tujuan_supplier_id": p.tujuan_supplier_id,
            "tujuan": sup.nama if sup else None, "status": p.status, "catatan": p.catatan,
            "dibuat_oleh": nama.get(p.dibuat_oleh), "created_at": p.created_at, "diajukan_at": p.diajukan_at,
            "approved_by": nama.get(p.approved_by), "approved_at": p.approved_at, "alasan_tolak": p.alasan_tolak,
            "dikirim_oleh": nama.get(p.dikirim_oleh), "dikirim_at": p.dikirim_at,
            "item": [{"id": d.id, "barang_id": b.id, "barang": b.nama, "satuan_beli": b.satuan_beli,
                      "qty_minta": d.qty_minta, "qty_disetujui": d.qty_disetujui, "alasan": d.alasan} for d, b in item]}


@router.get("/permintaan")
async def daftar_permintaan(status: str | None = None, db: AsyncSession = Depends(get_db), _=Depends(gudang)):
    stmt = select(InvPermintaan).order_by(InvPermintaan.created_at.desc()).limit(300)
    if status:
        stmt = stmt.where(InvPermintaan.status == status)
    return [await _permintaan(db, p) for p in (await db.execute(stmt)).scalars()]


@router.get("/permintaan/{id}")
async def ambil_permintaan(id: int, db: AsyncSession = Depends(get_db), _=Depends(gudang)):
    p = await db.get(InvPermintaan, id)
    if p is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Permintaan tidak ditemukan.")
    return await _permintaan(db, p)


@router.post("/permintaan", status_code=201)
async def buat_permintaan(data: sk.PermintaanTulis, db: AsyncSession = Depends(get_db), u: User = Depends(kepala)):
    p = await pengadaan.permintaan_simpan(db, data, u)
    await db.commit()
    return await _permintaan(db, p)


@router.put("/permintaan/{id}")
async def ubah_permintaan(id: int, data: sk.PermintaanTulis, db: AsyncSession = Depends(get_db),
                          u: User = Depends(kepala)):
    p = await pengadaan.permintaan_simpan(db, data, u, id)
    await db.commit()
    return await _permintaan(db, p)


@router.post("/permintaan/{id}/{aksi}")
async def aksi_permintaan(id: int, aksi: str, data: dict | None = None, db: AsyncSession = Depends(get_db),
                          u: User = Depends(gudang)):
    data = data or {}
    if aksi in ("ajukan", "setujui", "tolak") and not peran_boleh(u.peran, "ADMIN", "KOORDINATOR"):
        raise Ditolak("PERAN_DITOLAK", "Hanya koordinator lab yang boleh mengajukan, menyetujui, atau menolak permintaan.")
    if aksi == "kirim" and not peran_boleh(u.peran, "ADMIN", "LOGISTIK", "KOORDINATOR"):
        raise Ditolak("PERAN_DITOLAK", "Peran Anda tidak boleh melakukan ini.")
    setuju = sk.Persetujuan(**data).qty_disetujui if aksi == "setujui" else None
    p = await pengadaan.permintaan_aksi(db, id, aksi, u, alasan=data.get("alasan"), qty_disetujui=setuju)
    await db.commit()
    return await _permintaan(db, p)


# ---------------------------------------------------------------- penerimaan
async def _penerimaan(db: AsyncSession, p: InvPenerimaan) -> dict:
    sup = await db.get(InvSupplier, p.supplier_id)
    oleh = await db.get(User, p.diterima_oleh)
    pm = await db.get(InvPermintaan, p.permintaan_id) if p.permintaan_id else None
    item = (await db.execute(select(InvPenerimaanDetail, InvBarang, InvLokasi, InvBatch.kode)
                             .join(InvBarang, InvBarang.id == InvPenerimaanDetail.barang_id)
                             .join(InvLokasi, InvLokasi.id == InvPenerimaanDetail.lokasi_id)
                             .outerjoin(InvBatch, InvBatch.id == InvPenerimaanDetail.batch_id)
                             .where(InvPenerimaanDetail.penerimaan_id == p.id).order_by(InvPenerimaanDetail.id))).all()
    return {"id": p.id, "no_penerimaan": p.no_penerimaan, "supplier_id": p.supplier_id,
            "supplier": sup.nama if sup else None, "permintaan_id": p.permintaan_id,
            "no_permintaan": pm.no_permintaan if pm else None, "no_surat_jalan": p.no_surat_jalan,
            "no_faktur": p.no_faktur, "tgl_terima": p.tgl_terima, "suhu_saat_terima": p.suhu_saat_terima,
            "catatan": p.catatan, "diterima_oleh": oleh.nama if oleh else None, "status": p.status,
            "item": [{"id": d.id, "barang_id": b.id, "barang": b.nama, "satuan_beli": b.satuan_beli,
                      "satuan_pakai": b.satuan_pakai, "no_lot": d.no_lot, "tgl_expired": d.tgl_expired,
                      "qty_beli": d.qty_beli, "qty_pakai": d.qty_pakai, "harga_satuan_beli": d.harga_satuan_beli,
                      "kondisi_ok": d.kondisi_ok, "coa_ada": d.coa_ada, "lokasi_id": lk.id, "lokasi": lk.nama,
                      "hasil_cek": d.hasil_cek, "alasan": d.alasan, "batch_id": d.batch_id, "batch_kode": kode}
                     for d, b, lk, kode in item]}


@router.get("/penerimaan")
async def daftar_penerimaan(db: AsyncSession = Depends(get_db), _=Depends(gudang)):
    ps = (await db.execute(select(InvPenerimaan).order_by(InvPenerimaan.tgl_terima.desc(), InvPenerimaan.id.desc())
                           .limit(300))).scalars()
    return [await _penerimaan(db, p) for p in ps]


@router.get("/penerimaan/{id}")
async def ambil_penerimaan(id: int, db: AsyncSession = Depends(get_db), _=Depends(baca)):
    p = await db.get(InvPenerimaan, id)
    if p is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Penerimaan tidak ditemukan.")
    return await _penerimaan(db, p)


@router.post("/penerimaan", status_code=201)
async def buat_penerimaan(data: sk.PenerimaanTulis, db: AsyncSession = Depends(get_db), u: User = Depends(gudang)):
    p = await pengadaan.penerimaan_simpan(db, data, u)
    await db.commit()
    return await _penerimaan(db, p)


@router.put("/penerimaan/{id}")
async def ubah_penerimaan(id: int, data: sk.PenerimaanTulis, db: AsyncSession = Depends(get_db),
                          u: User = Depends(gudang)):
    p = await pengadaan.penerimaan_simpan(db, data, u, id)
    await db.commit()
    return await _penerimaan(db, p)


@router.post("/penerimaan/{id}/selesai")
async def selesai_penerimaan(id: int, db: AsyncSession = Depends(get_db), u: User = Depends(gudang)):
    p = await pengadaan.penerimaan_selesai(db, id, u)
    await db.commit()
    return await _penerimaan(db, p)


# ---------------------------------------------------------------- opname
async def _opname(db: AsyncSession, o: InvOpname, detail: bool = True) -> dict:
    lk = await db.get(InvLokasi, o.lokasi_id)
    hasil = {"id": o.id, "periode": o.periode, "lokasi_id": o.lokasi_id, "lokasi": lk.nama, "status": o.status,
             "created_at": o.created_at, "dihitung_at": o.dihitung_at, "approved_at": o.approved_at}
    if o.approved_by:
        hasil["approved_by"] = (await db.get(User, o.approved_by)).nama
    if detail:
        rows = (await db.execute(select(InvOpnameDetail, InvBatch, InvBarang).join(
            InvBatch, InvBatch.id == InvOpnameDetail.batch_id).join(InvBarang, InvBarang.id == InvBatch.barang_id)
            .where(InvOpnameDetail.opname_id == o.id).order_by(InvBarang.nama, InvBatch.tgl_expired))).all()
        hasil["item"] = [{"id": d.id, "batch_id": b.id, "batch_kode": b.kode, "barang": br.nama, "no_lot": b.no_lot,
                          "tgl_expired": b.tgl_expired, "satuan": br.satuan_pakai, "qty_sistem": d.qty_sistem,
                          "qty_fisik": d.qty_fisik, "selisih": d.selisih, "alasan": d.alasan} for d, b, br in rows]
    return hasil


@router.get("/opname")
async def daftar_opname(db: AsyncSession = Depends(get_db), _=Depends(baca)):
    os_ = (await db.execute(select(InvOpname).order_by(InvOpname.periode.desc(), InvOpname.id.desc()).limit(200))).scalars()
    return [await _opname(db, o, detail=False) for o in os_]


@router.get("/opname/{id}")
async def ambil_opname(id: int, db: AsyncSession = Depends(get_db), _=Depends(baca)):
    o = await db.get(InvOpname, id)
    if o is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Opname tidak ditemukan.")
    return await _opname(db, o)


@router.post("/opname", status_code=201)
async def buat_opname(data: sk.OpnameBuat, db: AsyncSession = Depends(get_db), u: User = Depends(analis)):
    o = await operasi.opname_buat(db, data, u)
    await db.commit()
    return await _opname(db, o)


@router.put("/opname/{id}")
async def isi_opname(id: int, data: list[sk.OpnameIsi], ajukan: bool = False, db: AsyncSession = Depends(get_db),
                     u: User = Depends(analis)):
    o = await operasi.opname_isi(db, id, data, u, ajukan)
    await db.commit()
    return await _opname(db, o)


@router.post("/opname/{id}/setujui")
async def setujui_opname(id: int, db: AsyncSession = Depends(get_db), u: User = Depends(kepala)):
    o = await operasi.opname_setujui(db, id, u)
    await db.commit()
    return await _opname(db, o)


# ---------------------------------------------------------------- pemusnahan
async def _ba(db: AsyncSession, p: InvPemusnahan) -> dict:
    oleh = await db.get(User, p.dibuat_oleh)
    rows = (await db.execute(select(InvPemusnahanDetail, InvBatch, InvBarang, InvLokasi).join(
        InvBatch, InvBatch.id == InvPemusnahanDetail.batch_id).join(InvBarang, InvBarang.id == InvBatch.barang_id)
        .join(InvLokasi, InvLokasi.id == InvBatch.lokasi_id).where(InvPemusnahanDetail.pemusnahan_id == p.id)
        .order_by(InvPemusnahanDetail.id))).all()
    return {"id": p.id, "no_berita_acara": p.no_berita_acara, "tgl": p.tgl, "saksi": p.saksi, "metode": p.metode,
            "catatan": p.catatan, "dibuat_oleh": oleh.nama if oleh else None, "created_at": p.created_at,
            "item": [{"batch_kode": b.kode, "barang": br.nama, "no_lot": b.no_lot, "tgl_expired": b.tgl_expired,
                      "lokasi": lk.nama, "qty": d.qty, "satuan": br.satuan_pakai, "alasan": d.alasan,
                      "nilai": (d.qty * (b.harga_satuan or 0)).quantize(Decimal("0.01"))} for d, b, br, lk in rows]}


@router.get("/pemusnahan")
async def daftar_pemusnahan(db: AsyncSession = Depends(get_db), _=Depends(kepala)):
    ps = (await db.execute(select(InvPemusnahan).order_by(InvPemusnahan.tgl.desc(), InvPemusnahan.id.desc())
                           .limit(200))).scalars()
    return [await _ba(db, p) for p in ps]


@router.get("/pemusnahan/{id}")
async def ambil_pemusnahan(id: int, db: AsyncSession = Depends(get_db), _=Depends(kepala)):
    p = await db.get(InvPemusnahan, id)
    if p is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Berita acara tidak ditemukan.")
    return await _ba(db, p)


@router.post("/pemusnahan", status_code=201)
async def buat_pemusnahan(data: sk.PemusnahanTulis, db: AsyncSession = Depends(get_db), u: User = Depends(kepala)):
    p = await operasi.musnahkan(db, data, u)
    await db.commit()
    return await _ba(db, p)


# ---------------------------------------------------------------- log suhu
@router.get("/suhu")
async def suhu_harian(tanggal: date | None = None, db: AsyncSession = Depends(get_db), _=Depends(baca)):
    tgl = tanggal or hari_ini()
    lokasi = list((await db.execute(select(InvLokasi).where(InvLokasi.aktif.is_(True), InvLokasi.wajib_log_suhu.is_(True))
                                    .order_by(InvLokasi.nama))).scalars())
    logs = (await db.execute(select(InvLogSuhu, User.nama).join(User, User.id == InvLogSuhu.petugas_id).where(
        InvLogSuhu.tanggal == tgl))).all()
    isi = {(lg.lokasi_id, lg.sesi): {"suhu": lg.suhu, "kelembapan": lg.kelembapan, "luar": lg.di_luar_rentang,
                                     "tindakan": lg.tindakan, "petugas": nama,
                                     "jam": lg.waktu.astimezone(zona()).strftime("%H:%M")} for lg, nama in logs}
    return {"tanggal": tgl, "sesi_wajib": list(pantau.SESI_WAJIB), "lokasi": [
        {"id": lk.id, "kode": lk.kode, "nama": lk.nama, "jenis": lk.jenis, "suhu_min": lk.suhu_min,
         "suhu_max": lk.suhu_max, "sesi": {s: isi.get((lk.id, s)) for s in ("PAGI", "SIANG", "SORE", "MALAM")}}
        for lk in lokasi]}


@router.post("/suhu", status_code=201)
async def simpan_suhu(data: sk.LogSuhuTulis, db: AsyncSession = Depends(get_db), u: User = Depends(analis)):
    log = await pantau.simpan_suhu(db, data, u)
    await db.commit()
    return {"id": log.id, "di_luar_rentang": log.di_luar_rentang}


@router.get("/suhu/rekap")
async def rekap_suhu(lokasi_id: int, bulan: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
                     db: AsyncSession = Depends(get_db), _=Depends(baca)):
    return await pantau.rekap_suhu(db, lokasi_id, bulan)


# ---------------------------------------------------------------- laporan
@router.get("/laporan")
async def jenis_laporan(u: User = Depends(gudang)):
    boleh = pantau.LAPORAN if peran_boleh(u.peran, "ADMIN", "KOORDINATOR") else {"nilai-persediaan": pantau.LAPORAN["nilai-persediaan"]}
    return [{"kode": k, "nama": v} for k, v in boleh.items()]


@router.get("/laporan/{jenis}")
async def laporan(jenis: str, dari: date | None = None, sampai: date | None = None, barang_id: int | None = None,
                  lokasi_id: int | None = None, format: str = "json", db: AsyncSession = Depends(get_db),
                  u: User = Depends(gudang)):
    if jenis != "nilai-persediaan" and not peran_boleh(u.peran, "ADMIN", "KOORDINATOR"):
        raise Ditolak("PERAN_DITOLAK", "Laporan ini hanya untuk koordinator lab.")
    sampai = sampai or hari_ini()
    dari = dari or sampai.replace(day=1)
    t = await pantau.laporan(db, jenis, dari, sampai, barang_id, lokasi_id)
    if format != "xlsx":
        return t
    return _xlsx(t, f"inventory-{jenis}-{dari:%Y%m%d}-{sampai:%Y%m%d}.xlsx")


def _xlsx(t: dict, nama: str) -> StreamingResponse:
    from openpyxl import Workbook
    from openpyxl.styles import Font

    wb = Workbook()
    ws = wb.active
    ws.title = "Laporan"
    ws.append([t["judul"]])
    ws["A1"].font = Font(bold=True, size=13)
    ws.append([])
    ws.append([k["label"] for k in t["kolom"]])
    for c in ws[3]:
        c.font = Font(bold=True)
    for r in t["baris"]:
        ws.append([float(v) if isinstance(v, Decimal) else v for v in (r.get(k["key"]) for k in t["kolom"])])
    if t.get("catatan"):
        ws.append([])
        ws.append([t["catatan"]])
    for i, k in enumerate(t["kolom"], start=1):
        lebar = max([len(str(k["label"]))] + [len(str(r.get(k["key"], ""))) for r in t["baris"][:500]])
        ws.column_dimensions[ws.cell(row=3, column=i).column_letter].width = min(60, lebar + 2)
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{nama}"'})


# ---------------------------------------------------------------- penjadwal
@router.post("/harian")
async def harian(request: Request, db: AsyncSession = Depends(get_db), u: User = Depends(butuh_peran("ADMIN"))):
    hasil = await operasi.tandai_kadaluarsa(db)
    await catat_audit(db, u.id, "INVENTORY_HARIAN", None, None, hasil)
    await db.commit()
    return {**hasil, **await pantau.ringkas_peringatan(db)}

