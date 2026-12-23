from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.errors import AturanDilanggar, TidakDitemukan
from lis.core.waktu import hari_ini
from lis.models import Hasil, HasilRiwayat, LabOrder, Pasien, Spesimen, SpesimenTipe, Unit, User
from lis.schemas.order import SpesimenBaca
from lis.schemas.spesimen import OrderSampling, SpesimenInfo
from lis.services.inventory import otomatis as inv_otomatis
from lis.services.order import ambil_order, rentang_hari
from lis.services.penomoran import format_barcode


def normal_barcode(s: str) -> str:
    return s.strip().upper()


async def _cari(db: AsyncSession, barcode: str, kunci: bool = False) -> tuple[Spesimen, LabOrder]:
    stmt = select(Spesimen).where(func.upper(Spesimen.barcode) == normal_barcode(barcode))
    if kunci:
        stmt = stmt.with_for_update()
    s = (await db.execute(stmt)).scalar_one_or_none()
    if s is None:
        raise TidakDitemukan("BARCODE_TIDAK_DIKENAL", f"Barcode {normal_barcode(barcode)} tidak terdaftar di LIS.")
    o = await ambil_order(db, s.order_id, kunci=kunci)
    if kunci and o.status == "BATAL":
        raise AturanDilanggar("ORDER_BATAL", f"Order {o.no_lab} sudah dibatalkan.")
    return s, o


def _status_salah(s: Spesimen, aksi: str) -> AturanDilanggar:
    return AturanDilanggar("STATUS_TIDAK_SESUAI", f"Tabung {s.barcode} berstatus {s.status}, tidak bisa {aksi}.")


async def info(db: AsyncSession, barcode: str) -> SpesimenInfo:
    s, o = await _cari(db, barcode)
    t = await db.get(SpesimenTipe, s.spesimen_tipe_id)
    p = await db.get(Pasien, o.pasien_id)
    return SpesimenInfo(
        id=s.id, barcode=s.barcode, tipe_kode=t.kode, tipe_nama=t.nama, warna_tabung=t.warna_tabung, status=s.status,
        waktu_ambil=s.waktu_ambil, waktu_terima=s.waktu_terima, alasan_tolak=s.alasan_tolak, order_id=o.id,
        lokasi_simpan=s.lokasi_simpan, waktu_simpan=s.waktu_simpan, waktu_musnah=s.waktu_musnah,
        no_lab=o.no_lab, order_status=o.status, prioritas=o.prioritas, pasien_nama=p.nama, no_rm=p.no_rm, jk=p.jk,
        tgl_lahir=p.tgl_lahir,
    )


async def _perbarui_status_order(db: AsyncSession, o: LabOrder) -> None:
    """Order maju ke DITERIMA bila semua tabung aktif (bukan DITOLAK) sudah diterima,
    atau ke PROSES bila saat itu sudah ada hasil terisi."""
    await db.flush()
    belum = (await db.execute(select(func.count()).where(
        Spesimen.order_id == o.id, Spesimen.status.in_(("MENUNGGU", "DIAMBIL"))))).scalar()
    if o.status not in ("ORDER", "SAMPLING", "DITERIMA"):
        return
    if belum:
        if o.status == "ORDER":
            ada_ambil = (await db.execute(select(func.count()).where(
                Spesimen.order_id == o.id, Spesimen.status != "MENUNGGU"))).scalar()
            if ada_ambil:
                o.status = "SAMPLING"
        return
    ada_hasil = (await db.execute(select(func.count()).where(
        Hasil.order_id == o.id, Hasil.status != "KOSONG"))).scalar()
    o.status = "PROSES" if ada_hasil else "DITERIMA"


async def ambil(db: AsyncSession, barcode: str, user: User) -> Spesimen:
    s, o = await _cari(db, barcode, kunci=True)
    if s.status != "MENUNGGU":
        raise _status_salah(s, "dicatat diambil")
    s.status, s.waktu_ambil, s.petugas_ambil = "DIAMBIL", datetime.now(timezone.utc), user.id
    await _perbarui_status_order(db, o)
    return s


def umur_jam(s: Spesimen, sampai: datetime | None = None) -> float | None:
    if s.waktu_ambil is None:
        return None
    return ((sampai or datetime.now(timezone.utc)) - s.waktu_ambil).total_seconds() / 3600


def lewat_stabilitas(s: Spesimen, t: SpesimenTipe, sampai: datetime | None = None) -> bool:
    umur = umur_jam(s, sampai)
    return bool(t.stabilitas_jam) and umur is not None and umur > t.stabilitas_jam


async def terima(db: AsyncSession, barcode: str, user: User, konfirmasi_stabilitas: bool = False) -> Spesimen:
    s, o = await _cari(db, barcode, kunci=True)
    if s.status not in ("MENUNGGU", "DIAMBIL"):
        raise _status_salah(s, "diterima")
    t = await db.get(SpesimenTipe, s.spesimen_tipe_id)
    if lewat_stabilitas(s, t):
        if not konfirmasi_stabilitas:
            raise AturanDilanggar(
                "LEWAT_STABILITAS", f"Tabung {s.barcode} diambil {umur_jam(s):.0f} jam lalu, melewati batas stabilitas "
                f"{t.nama} ({t.stabilitas_jam} jam). Sebaiknya tolak dan minta sampel baru; terima hanya bila sampel "
                "disimpan sesuai syarat.", umur_jam=round(umur_jam(s), 1), batas_jam=t.stabilitas_jam)
        await catat_audit(db, user.id, "TERIMA_LEWAT_STABILITAS", "spesimen", s.id,
                          {"barcode": s.barcode, "umur_jam": round(umur_jam(s), 1), "batas_jam": t.stabilitas_jam})
    sekarang = datetime.now(timezone.utc)
    if s.status == "MENUNGGU":
        s.waktu_ambil, s.petugas_ambil = sekarang, user.id
    s.status, s.waktu_terima, s.petugas_terima = "DITERIMA", sekarang, user.id
    await _perbarui_status_order(db, o)
    await inv_otomatis.aman(db, lambda: inv_otomatis.spesimen_terpakai(db, s, user.id))  # tabung terpakai
    return s


async def tolak(db: AsyncSession, barcode: str, alasan: str, user: User) -> Spesimen:
    """Tolak tabung, buat tabung pengganti, pindahkan baris hasil ke pengganti.
    Hasil DRAFT dari tabung yang ditolak dikosongkan (dicatat di riwayat)."""
    s, o = await _cari(db, barcode, kunci=True)
    if s.status not in ("DIAMBIL", "DITERIMA"):
        raise _status_salah(s, "ditolak")
    hasil = list((await db.execute(select(Hasil).where(Hasil.spesimen_id == s.id).with_for_update())).scalars())
    if any(h.status in ("VERIFIKASI", "VALIDASI") for h in hasil):
        raise AturanDilanggar("HASIL_TERKUNCI", "Hasil dari tabung ini sudah diverifikasi, tabung tidak bisa ditolak.")
    s.status, s.alasan_tolak = "DITOLAK", alasan
    # Tabung yang ditolak tetap terpakai (idempoten bila sudah dipotong saat diterima).
    await inv_otomatis.aman(db, lambda: inv_otomatis.spesimen_terpakai(db, s, user.id))
    ke = 1 + max(int(b.rsplit("-", 1)[1]) for b in (await db.execute(
        select(Spesimen.barcode).where(Spesimen.order_id == o.id))).scalars())
    baru = Spesimen(order_id=o.id, spesimen_tipe_id=s.spesimen_tipe_id, barcode=format_barcode(o.no_lab, ke))
    db.add(baru)
    await db.flush()
    for h in hasil:
        h.spesimen_id = baru.id
        if h.status == "DRAFT":
            db.add(HasilRiwayat(hasil_id=h.id, nilai_lama=h.nilai, nilai_baru=None, status_lama="DRAFT",
                                status_baru="KOSONG", alasan=f"Spesimen ditolak: {alasan}", user_id=user.id))
            h.status, h.nilai, h.nilai_numerik, h.flag = "KOSONG", None, None, None
            h.input_by = h.input_at = None
    if o.status in ("ORDER", "SAMPLING", "DITERIMA", "PROSES"):
        o.status = "SAMPLING"
    await db.flush()
    return baru


async def daftar_sampling(db: AsyncSession) -> list[OrderSampling]:
    awal, akhir = rentang_hari(hari_ini())
    rows = (await db.execute(
        select(LabOrder, Pasien.nama, Pasien.no_rm, Unit.nama)
        .join(Pasien, Pasien.id == LabOrder.pasien_id).outerjoin(Unit, Unit.id == LabOrder.unit_id)
        .where(LabOrder.status.in_(("ORDER", "SAMPLING")), LabOrder.tgl_order >= awal - timedelta(days=1),
               LabOrder.tgl_order < akhir)
        .order_by((LabOrder.prioritas == "CITO").desc(), LabOrder.tgl_order, LabOrder.id)
    )).all()
    ids = [o.id for o, *_ in rows]
    tabung: dict[int, list[SpesimenBaca]] = {}
    for s, t in await db.execute(
        select(Spesimen, SpesimenTipe).join(SpesimenTipe, SpesimenTipe.id == Spesimen.spesimen_tipe_id)
        .where(Spesimen.order_id.in_(ids)).order_by(Spesimen.barcode)
    ):
        tabung.setdefault(s.order_id, []).append(SpesimenBaca(
            id=s.id, barcode=s.barcode, tipe_kode=t.kode, tipe_nama=t.nama, warna_tabung=t.warna_tabung,
            status=s.status, waktu_ambil=s.waktu_ambil, waktu_terima=s.waktu_terima, alasan_tolak=s.alasan_tolak))
    return [OrderSampling(id=o.id, no_lab=o.no_lab, status=o.status, prioritas=o.prioritas, tgl_order=o.tgl_order,
                          pasien_nama=n, no_rm=rm, unit_nama=u, spesimen=tabung.get(o.id, []))
            for o, n, rm, u in rows]


# ------------------------------------------------------------------ penyimpanan dan pemusnahan (temuan T12)
async def _lama_simpan(db: AsyncSession) -> timedelta:
    from lis.api.pengaturan import angka

    return timedelta(days=await angka(db, "lama_simpan_spesimen_hari"))


async def simpan(db: AsyncSession, barcode: str, lokasi: str, user: User) -> Spesimen:
    from lis.core.audit import catat_audit

    s, o = await _cari(db, barcode, kunci=True)
    if s.status != "DITERIMA":
        raise _status_salah(s, "disimpan (hanya tabung yang sudah diterima lab)")
    if s.waktu_musnah:
        raise AturanDilanggar("SUDAH_DIMUSNAHKAN", f"Tabung {s.barcode} sudah dimusnahkan.")
    s.lokasi_simpan, s.waktu_simpan, s.petugas_simpan = lokasi.strip(), datetime.now(timezone.utc), user.id
    await catat_audit(db, user.id, "SIMPAN_SPESIMEN", "spesimen", s.id, {"barcode": s.barcode, "lokasi": s.lokasi_simpan})
    return s


async def musnahkan(db: AsyncSession, barcode: str, user: User) -> Spesimen:
    from lis.core.audit import catat_audit
    from lis.core.waktu import format_tanggal

    s, o = await _cari(db, barcode, kunci=True)
    if s.waktu_musnah:
        raise AturanDilanggar("SUDAH_DIMUSNAHKAN", f"Tabung {s.barcode} sudah dimusnahkan.")
    if s.status != "DITERIMA":
        raise _status_salah(s, "dimusnahkan lewat menu ini")
    if o.status not in ("SELESAI", "BATAL"):
        raise AturanDilanggar("BELUM_BOLEH_DIMUSNAHKAN",
                              f"Order {o.no_lab} belum selesai. Tabung mungkin masih diperlukan untuk pemeriksaan ulang.")
    mulai = s.waktu_terima + await _lama_simpan(db)
    if datetime.now(timezone.utc) < mulai:
        raise AturanDilanggar("BELUM_BOLEH_DIMUSNAHKAN", f"Tabung {s.barcode} wajib disimpan sampai {format_tanggal(mulai)}.")
    s.waktu_musnah, s.petugas_musnah = datetime.now(timezone.utc), user.id
    await catat_audit(db, user.id, "MUSNAH_SPESIMEN", "spesimen", s.id, {"barcode": s.barcode, "lokasi": s.lokasi_simpan})
    return s


async def daftar_simpanan(db: AsyncSession, jatuh_tempo: bool = False) -> list[dict]:
    lama = await _lama_simpan(db)
    sekarang = datetime.now(timezone.utc)
    rows = await db.execute(
        select(Spesimen, SpesimenTipe.nama, LabOrder.no_lab, LabOrder.status, Pasien.nama)
        .join(SpesimenTipe, SpesimenTipe.id == Spesimen.spesimen_tipe_id).join(LabOrder, LabOrder.id == Spesimen.order_id)
        .join(Pasien, Pasien.id == LabOrder.pasien_id)
        .where(Spesimen.waktu_simpan.is_not(None), Spesimen.waktu_musnah.is_(None)).order_by(Spesimen.waktu_terima))
    hasil = []
    for s, tipe, no_lab, st, nama in rows:
        mulai = s.waktu_terima + lama if s.waktu_terima else None
        boleh = st in ("SELESAI", "BATAL") and mulai is not None and sekarang >= mulai
        if jatuh_tempo and not boleh:
            continue
        hasil.append({"barcode": s.barcode, "tipe_nama": tipe, "no_lab": no_lab, "order_status": st, "pasien_nama": nama,
                      "lokasi_simpan": s.lokasi_simpan, "waktu_terima": s.waktu_terima, "waktu_simpan": s.waktu_simpan,
                      "boleh_dimusnahkan_mulai": mulai, "boleh_dimusnahkan": boleh})
    return hasil
