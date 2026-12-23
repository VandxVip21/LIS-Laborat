from datetime import datetime, time, timedelta, timezone

from sqlalchemy import delete, func, literal_column, or_, select
from sqlalchemy.dialects.postgresql import aggregate_order_by
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.errors import AturanDilanggar, TidakDitemukan
from lis.core.waktu import hari_ini, zona
from lis.models import (
    Dokter, Hasil, LabOrder, LabOrderItem, LabTest, LabTestPanel, Pasien, Penjamin, Spesimen, SpesimenTipe, Unit,
    User,
)
from lis.schemas.order import ItemBaca, OrderBaru, OrderDetail, OrderRingkas, Ref, SpesimenBaca
from lis.schemas.pasien import PasienBaca
from lis.services.penomoran import format_barcode, format_no_lab, nomor_berikutnya

STATUS_BISA_BATAL = ("ORDER", "SAMPLING", "DITERIMA")


async def ambil_order(db: AsyncSession, order_id: int, kunci: bool = False) -> LabOrder:
    stmt = select(LabOrder).where(LabOrder.id == order_id).execution_options(populate_existing=True)
    if kunci:
        stmt = stmt.with_for_update()
    o = (await db.execute(stmt)).scalar_one_or_none()
    if o is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Order tidak ditemukan.")
    return o


async def _parameter(db: AsyncSession, tes: list[LabTest]) -> list[tuple[LabTest, LabTest]]:
    """(item yang dipesan, parameter aktual). Panel dipecah ke anggotanya berurutan."""
    panel_ids = [t.id for t in tes if t.is_panel]
    anggota: dict[int, list[LabTest]] = {}
    if panel_ids:
        rows = await db.execute(
            select(LabTestPanel.panel_id, LabTest).join(LabTest, LabTest.id == LabTestPanel.test_id)
            .where(LabTestPanel.panel_id.in_(panel_ids)).order_by(LabTestPanel.urutan, LabTest.id)
        )
        for pid, t in rows:
            anggota.setdefault(pid, []).append(t)
    return [(t, p) for t in tes for p in (anggota.get(t.id, []) if t.is_panel else [t])]


async def buat_order(db: AsyncSession, data: OrderBaru, user: User) -> LabOrder:
    pasien = await db.get(Pasien, data.pasien_id)
    if pasien is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Pasien tidak ditemukan.")
    if pasien.digabung_ke is not None:
        raise AturanDilanggar("PASIEN_DIGABUNG", f"Data pasien {pasien.no_rm} sudah digabung ke pasien lain. "
                              "Cari pasiennya lagi dan pakai data yang aktif.")
    if len(set(data.test_ids)) != len(data.test_ids):
        raise AturanDilanggar("PEMERIKSAAN_GANDA", "Pemeriksaan yang sama dipilih lebih dari sekali.")
    peta = {t.id: t for t in (await db.execute(select(LabTest).where(LabTest.id.in_(data.test_ids)))).scalars()}
    if len(peta) != len(data.test_ids):
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Pemeriksaan tidak ditemukan.")
    tes = [peta[i] for i in data.test_ids]
    tidak = [t.kode for t in tes if not t.aktif or not t.is_orderable]
    if tidak:
        raise AturanDilanggar("TIDAK_BISA_DIPESAN", f"Pemeriksaan tidak bisa dipesan langsung: {', '.join(tidak)}.")
    pasangan = await _parameter(db, tes)
    hitung: dict[str, int] = {}
    for _, p in pasangan:
        hitung[p.kode] = hitung.get(p.kode, 0) + 1
    ganda = [k for k, n in hitung.items() if n > 1]
    if ganda:
        raise AturanDilanggar("PEMERIKSAAN_GANDA", f"Parameter dipesan dua kali (mungkin lewat panel): {', '.join(ganda)}.")

    tgl = hari_ini()
    no_lab = format_no_lab(tgl, await nomor_berikutnya(db, "NO_LAB", tgl))
    order = LabOrder(no_lab=no_lab, no_order=f"ORD{no_lab}", created_by=user.id,
                     **data.model_dump(exclude={"test_ids"}))
    db.add(order)
    await db.flush()
    items = {t.id: LabOrderItem(order_id=order.id, test_id=t.id, harga=t.tarif) for t in tes}
    db.add_all(items.values())

    spesimen: dict[int, Spesimen] = {}
    for item, p in pasangan:
        tipe = p.spesimen_tipe_id or item.spesimen_tipe_id
        if tipe and tipe not in spesimen:
            spesimen[tipe] = Spesimen(order_id=order.id, spesimen_tipe_id=tipe,
                                      barcode=format_barcode(no_lab, len(spesimen) + 1))
    db.add_all(spesimen.values())
    await db.flush()
    for item, p in pasangan:
        tipe = p.spesimen_tipe_id or item.spesimen_tipe_id
        db.add(Hasil(order_id=order.id, order_item_id=items[item.id].id, test_id=p.id,
                     spesimen_id=spesimen[tipe].id if tipe else None))
    await catat_audit(db, user.id, "BUAT_ORDER", "lab_order", order.id, {"no_lab": no_lab})
    await db.flush()
    return order


async def _ada_hasil(db: AsyncSession, *kondisi) -> bool:
    return (await db.execute(select(Hasil.id).where(*kondisi, Hasil.status != "KOSONG").limit(1))).first() is not None


async def batal_order(db: AsyncSession, order_id: int, alasan: str, user: User) -> LabOrder:
    o = await ambil_order(db, order_id, kunci=True)
    if o.status not in STATUS_BISA_BATAL or await _ada_hasil(db, Hasil.order_id == o.id):
        raise AturanDilanggar("SUDAH_ADA_HASIL", "Order yang sudah punya hasil atau sudah selesai tidak bisa dibatalkan.")
    o.status, o.alasan_batal, o.dibatalkan_oleh = "BATAL", alasan, user.id
    await catat_audit(db, user.id, "BATAL_ORDER", "lab_order", o.id, {"no_lab": o.no_lab})
    return o


async def tandai_lunas(db: AsyncSession, order_id: int, user: User) -> None:
    o = await ambil_order(db, order_id, kunci=True)
    if o.status == "BATAL":
        raise AturanDilanggar("ORDER_BATAL", f"Order {o.no_lab} sudah dibatalkan.")
    if o.lunas_at is not None:
        raise AturanDilanggar("SUDAH_LUNAS", f"Order {o.no_lab} sudah ditandai lunas.")
    o.lunas_at, o.lunas_oleh = datetime.now(timezone.utc), user.id
    await catat_audit(db, user.id, "TANDAI_LUNAS", "lab_order", o.id, {"no_lab": o.no_lab})


async def batal_lunas(db: AsyncSession, order_id: int, alasan: str, user: User) -> None:
    o = await ambil_order(db, order_id, kunci=True)
    if o.lunas_at is None:
        raise AturanDilanggar("BELUM_LUNAS", f"Order {o.no_lab} belum ditandai lunas.")
    o.lunas_at = o.lunas_oleh = None
    await catat_audit(db, user.id, "BATAL_LUNAS", "lab_order", o.id, {"no_lab": o.no_lab, "alasan": alasan})


async def batal_item(db: AsyncSession, item_id: int, alasan: str, user: User) -> LabOrder:
    item = await db.get(LabOrderItem, item_id)
    if item is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Item order tidak ditemukan.")
    o = await ambil_order(db, item.order_id, kunci=True)
    if item.status != "AKTIF" or o.status not in STATUS_BISA_BATAL + ("PROSES",):
        raise AturanDilanggar("STATUS_TIDAK_SESUAI", "Item ini tidak bisa dibatalkan.")
    if await _ada_hasil(db, Hasil.order_item_id == item.id):
        raise AturanDilanggar("SUDAH_ADA_HASIL", "Pemeriksaan yang sudah punya hasil tidak bisa dibatalkan.")
    aktif = (await db.execute(select(func.count()).where(LabOrderItem.order_id == o.id,
                                                         LabOrderItem.status == "AKTIF"))).scalar()
    if aktif <= 1:
        raise AturanDilanggar("ITEM_TERAKHIR", "Ini pemeriksaan terakhir di order. Batalkan ordernya saja.")
    item.status = "BATAL"
    await db.execute(delete(Hasil).where(Hasil.order_item_id == item.id))
    dipakai = select(Hasil.spesimen_id).where(Hasil.order_id == o.id, Hasil.spesimen_id.is_not(None))
    await db.execute(delete(Spesimen).where(Spesimen.order_id == o.id, Spesimen.status == "MENUNGGU",
                                            Spesimen.id.not_in(dipakai)))
    await catat_audit(db, user.id, "BATAL_ITEM", "lab_order_item", item.id, {"no_lab": o.no_lab, "alasan": alasan})
    return o


async def muat_detail(db: AsyncSession, order_id: int) -> OrderDetail:
    await db.flush()
    o = await ambil_order(db, order_id)
    pasien = await db.get(Pasien, o.pasien_id)

    async def ref(model, id_):
        if id_ is None:
            return None
        r = await db.get(model, id_)
        return Ref(id=r.id, nama=r.nama) if r else None

    items = [
        ItemBaca(id=i.id, test_id=t.id, test_kode=t.kode, test_nama=t.nama, harga=i.harga, status=i.status)
        for i, t in await db.execute(
            select(LabOrderItem, LabTest).join(LabTest, LabTest.id == LabOrderItem.test_id)
            .where(LabOrderItem.order_id == o.id).order_by(LabOrderItem.id)
            .execution_options(populate_existing=True))
    ]
    spesimen = [
        SpesimenBaca(id=s.id, barcode=s.barcode, tipe_kode=t.kode, tipe_nama=t.nama, warna_tabung=t.warna_tabung,
                     status=s.status, waktu_ambil=s.waktu_ambil, waktu_terima=s.waktu_terima,
                     alasan_tolak=s.alasan_tolak)
        for s, t in await db.execute(
            select(Spesimen, SpesimenTipe).join(SpesimenTipe, SpesimenTipe.id == Spesimen.spesimen_tipe_id)
            .where(Spesimen.order_id == o.id).order_by(Spesimen.barcode)
            .execution_options(populate_existing=True))
    ]
    return OrderDetail(
        id=o.id, no_lab=o.no_lab, no_order=o.no_order, no_rawat=o.no_rawat, status=o.status, prioritas=o.prioritas,
        sumber=o.sumber, tgl_order=o.tgl_order, tgl_selesai=o.tgl_selesai, pasien=PasienBaca.model_validate(pasien),
        dokter=await ref(Dokter, o.dokter_pengirim_id), unit=await ref(Unit, o.unit_id),
        penjamin=await ref(Penjamin, o.penjamin_id), diagnosa_klinis=o.diagnosa_klinis, catatan=o.catatan,
        alasan_batal=o.alasan_batal, lunas_at=o.lunas_at,
        lunas_oleh=(await db.get(User, o.lunas_oleh)).nama if o.lunas_oleh else None, total_harga=sum((i.harga for i in items if i.status == "AKTIF"), start=0),
        items=items, spesimen=spesimen,
    )


def rentang_hari(tgl) -> tuple[datetime, datetime]:
    awal = datetime.combine(tgl, time.min, tzinfo=zona()).astimezone(timezone.utc)
    return awal, awal + timedelta(days=1)


async def daftar_order(db: AsyncSession, tanggal=None, status=None, prioritas=None, unit_id=None,
                       q: str | None = None) -> list[OrderRingkas]:
    pemeriksaan = (
        select(func.string_agg(LabTest.kode, aggregate_order_by(literal_column("', '"), LabOrderItem.id)))
        .select_from(LabOrderItem).join(LabTest, LabTest.id == LabOrderItem.test_id)
        .where(LabOrderItem.order_id == LabOrder.id, LabOrderItem.status == "AKTIF")
        .scalar_subquery()
    )
    stmt = (
        select(LabOrder, Pasien.nama, Pasien.no_rm, Unit.nama, pemeriksaan)
        .join(Pasien, Pasien.id == LabOrder.pasien_id).outerjoin(Unit, Unit.id == LabOrder.unit_id)
        .order_by(LabOrder.tgl_order.desc(), LabOrder.id.desc()).limit(300)
    )
    if q and q.strip():
        q = q.strip()
        stmt = stmt.where(or_(LabOrder.no_lab == q, Pasien.no_rm == q, Pasien.nama.ilike(f"%{q}%")))
    if tanggal or not q:
        awal, akhir = rentang_hari(tanggal or hari_ini())
        stmt = stmt.where(LabOrder.tgl_order >= awal, LabOrder.tgl_order < akhir)
    if status:
        stmt = stmt.where(LabOrder.status == status)
    if prioritas:
        stmt = stmt.where(LabOrder.prioritas == prioritas)
    if unit_id:
        stmt = stmt.where(LabOrder.unit_id == unit_id)
    return [
        OrderRingkas(id=o.id, no_lab=o.no_lab, status=o.status, prioritas=o.prioritas, tgl_order=o.tgl_order,
                     pasien_nama=nama, no_rm=rm, unit_nama=unit, pemeriksaan=pem or "", lunas=o.lunas_at is not None)
        for o, nama, rm, unit, pem in await db.execute(stmt)
    ]
