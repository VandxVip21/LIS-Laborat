from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import exists, func, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from lis.core.errors import AturanDilanggar, TidakDitemukan, TidakValid
from lis.core.waktu import tanggal_lokal
from lis.models import (
    Hasil, HasilRiwayat, LabKategori, LabOrder, LabOrderItem, LabTest, NilaiKritisLapor, Pasien, User,
)
from lis.schemas.hasil import HasilBaris, HasilInput, Jumlah, OrderKerja, Sebelumnya
from lis.services.flag import hitung_flag, parse_number
from lis.services.order import ambil_order
from lis.services.rujukan import pilih_rujukan, umur_hari
from lis.services.rumus import RumusTidakValid, evaluasi_rumus

TERKUNCI = ("VERIFIKASI", "VALIDASI")
KRITIS = ("LL", "HH")


def pilihan_dari(t: LabTest) -> list[str]:
    return [p.strip() for p in (t.pilihan_hasil or "").split("|") if p.strip()]


def format_angka(num: Decimal, desimal: int, prefix: str = "") -> str:
    q = Decimal(1).scaleb(-desimal)
    return f"{prefix}{num.quantize(q, rounding=ROUND_HALF_UP)}"


class _Konteks:
    """Data yang dibutuhkan untuk menghitung nilai/flag satu order."""

    def __init__(self, order: LabOrder, pasien: Pasien):
        self.order, self.pasien = order, pasien
        self.umur = umur_hari(pasien.tgl_lahir, tanggal_lokal(order.tgl_order))


async def konteks(db: AsyncSession, order: LabOrder) -> _Konteks:
    return _Konteks(order, await db.get(Pasien, order.pasien_id))


async def terapkan_nilai(db: AsyncSession, k: _Konteks, h: Hasil, t: LabTest, nilai: str | None) -> None:
    """Isi nilai, nilai_numerik, flag, satuan, rujukan_teks sesuai tipe pemeriksaan. 422 bila tidak valid."""
    nilai = (nilai or "").strip() or None
    if nilai is None:
        h.nilai = h.nilai_numerik = h.flag = None
        return
    h.satuan = t.satuan
    if t.tipe_hasil in ("NUMERIK", "HITUNG"):
        p = parse_number(nilai)
        if p is None:
            raise TidakValid("NILAI_TIDAK_VALID", f"Nilai {t.kode} harus angka, mis. 12.4 atau <0.1.")
        num, prefix = p
        ref = await pilih_rujukan(db, t.id, k.pasien.jk, k.umur)
        h.nilai, h.nilai_numerik = format_angka(num, t.desimal, prefix), num
        h.flag, h.rujukan_teks = hitung_flag(num, ref), ref.teks_rujukan if ref else None
    elif t.tipe_hasil == "PILIHAN":
        cocok = [p for p in pilihan_dari(t) if p.lower() == nilai.lower()]
        if not cocok:
            raise TidakValid("NILAI_TIDAK_VALID", f"Nilai {t.kode} harus salah satu dari: {', '.join(pilihan_dari(t))}.")
        h.nilai, h.nilai_numerik, h.flag = cocok[0], None, None
    else:
        h.nilai, h.nilai_numerik, h.flag = nilai, None, None


def riwayat(h: Hasil, nilai_lama, status_lama, alasan: str | None, user: User) -> HasilRiwayat:
    return HasilRiwayat(hasil_id=h.id, nilai_lama=nilai_lama, nilai_baru=h.nilai, status_lama=status_lama,
                        status_baru=h.status, alasan=alasan, user_id=user.id)


async def _hasil_order(db: AsyncSession, order_id: int, kunci: bool = False) -> list[tuple[Hasil, LabTest]]:
    stmt = (select(Hasil, LabTest).join(LabTest, LabTest.id == Hasil.test_id)
            .where(Hasil.order_id == order_id).order_by(Hasil.id))
    if kunci:
        stmt = stmt.with_for_update(of=Hasil)
    return [tuple(r) for r in await db.execute(stmt)]


async def hitung_ulang(db: AsyncSession, k: _Konteks, baris: list[tuple[Hasil, LabTest]], user: User) -> None:
    """Isi ulang semua parameter HITUNG dari komponen yang sudah terisi di order yang sama."""
    angka = {t.kode: h.nilai_numerik for h, t in baris if h.status != "KOSONG" and h.nilai_numerik is not None}
    sekarang = datetime.now(UTC)
    for h, t in baris:
        if t.tipe_hasil != "HITUNG" or h.status in TERKUNCI or not t.rumus:
            continue
        try:
            v = evaluasi_rumus(t.rumus, angka)
        except RumusTidakValid:
            v = None
        lama, status_lama = h.nilai, h.status
        await terapkan_nilai(db, k, h, t, None if v is None else format_angka(v, t.desimal))
        if h.nilai == lama:
            continue
        h.status = "DRAFT" if h.nilai is not None else "KOSONG"
        h.sumber, h.input_by, h.input_at = "HITUNG", user.id, sekarang
        if lama is not None:
            db.add(riwayat(h, lama, status_lama, "Dihitung ulang dari rumus", user))
        if h.nilai is not None:
            angka[t.kode] = h.nilai_numerik


async def perbarui_status_order_hasil(db: AsyncSession, o: LabOrder) -> None:
    if o.status in ("ORDER", "SAMPLING", "DITERIMA"):
        ada = (await db.execute(select(func.count()).where(Hasil.order_id == o.id, Hasil.status != "KOSONG"))).scalar()
        if ada:
            o.status = "PROSES"


async def simpan_hasil(db: AsyncSession, order_id: int, entri: list[HasilInput], user: User) -> None:
    o = await ambil_order(db, order_id, kunci=True)
    if o.status == "BATAL":
        raise AturanDilanggar("ORDER_BATAL", f"Order {o.no_lab} sudah dibatalkan.")
    baris = await _hasil_order(db, order_id, kunci=True)
    peta = {h.id: (h, t) for h, t in baris}
    if any(e.hasil_id not in peta for e in entri):
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Ada hasil yang bukan milik order ini.")
    terkunci = [peta[e.hasil_id][1].kode for e in entri if peta[e.hasil_id][0].status in TERKUNCI]
    if terkunci:
        raise AturanDilanggar("HASIL_TERKUNCI", f"Hasil sudah diverifikasi, tidak bisa diubah di sini: "
                              f"{', '.join(terkunci)}. Muat ulang halaman.")
    k = await konteks(db, o)
    sekarang = datetime.now(UTC)
    butuh_alasan = []
    for e in entri:
        h, t = peta[e.hasil_id]
        if t.tipe_hasil == "HITUNG":
            raise TidakValid("NILAI_TIDAK_VALID", f"{t.kode} dihitung otomatis dari rumus dan tidak bisa diisi manual.")
        lama, status_lama = h.nilai, h.status
        await terapkan_nilai(db, k, h, t, e.nilai)
        if e.catatan is not None:
            h.catatan = e.catatan.strip() or None
        if h.nilai == lama:
            continue
        if lama is not None and (h.sumber == "ALAT" or (h.input_by and h.input_by != user.id)) and not (e.alasan or "").strip():
            butuh_alasan.append(t.kode)
            continue
        h.status = "DRAFT" if h.nilai is not None else "KOSONG"
        h.sumber, h.alat_id, h.input_by, h.input_at = "MANUAL", None, user.id, sekarang
        if lama is not None:
            db.add(riwayat(h, lama, status_lama, (e.alasan or "").strip() or None, user))
    if butuh_alasan:
        raise AturanDilanggar("ALASAN_WAJIB", "Hasil dari alat atau dari analis lain diubah. Isi alasan perubahan.",
                              kode_tes=butuh_alasan)
    await hitung_ulang(db, k, baris, user)
    await perbarui_status_order_hasil(db, o)
    await db.flush()


async def baris_hasil(db: AsyncSession, order_id: int) -> list[HasilBaris]:
    o = await ambil_order(db, order_id)
    ui, uv, uval = aliased(User), aliased(User), aliased(User)
    dilapor = exists().where(NilaiKritisLapor.hasil_id == Hasil.id)
    rows = (await db.execute(
        select(Hasil, LabTest, LabKategori.nama, ui.nama, uv.nama, uval.nama, dilapor)
        .join(LabTest, LabTest.id == Hasil.test_id).join(LabKategori, LabKategori.id == LabTest.kategori_id)
        .outerjoin(ui, ui.id == Hasil.input_by).outerjoin(uv, uv.id == Hasil.verified_by)
        .outerjoin(uval, uval.id == Hasil.validated_by)
        .where(Hasil.order_id == order_id)
        .order_by(LabKategori.urutan, LabTest.urutan_cetak, LabTest.id)
    )).all()
    # Hasil tervalidasi terakhir pasien yang sama, pemeriksaan sama, order lain.
    h2, o2 = aliased(Hasil), aliased(LabOrder)
    sebelum_q = (
        select(h2.test_id, h2.nilai, h2.flag, h2.validated_at)
        .join(o2, o2.id == h2.order_id)
        .where(o2.pasien_id == o.pasien_id, o2.id != o.id, h2.status == "VALIDASI", h2.nilai.is_not(None),
               h2.test_id.in_([t.id for _, t, *_ in rows]))
        .order_by(h2.test_id, h2.validated_at.desc())
        .ext(distinct_on(h2.test_id))
    )
    sebelum = {tid: Sebelumnya(nilai=n, flag=f, waktu=w) for tid, n, f, w in await db.execute(sebelum_q)}
    return [
        HasilBaris(
            id=h.id, test_id=t.id, kode=t.kode, nama=t.nama, kategori=kat, tipe_hasil=t.tipe_hasil,
            pilihan=pilihan_dari(t), nilai=h.nilai, flag=h.flag, satuan=h.satuan or t.satuan,
            rujukan_teks=h.rujukan_teks, metode=t.metode, status=h.status, sumber=h.sumber, catatan=h.catatan,
            input_by_nama=ni, verified_by_nama=nv, validated_by_nama=nval, sebelumnya=sebelum.get(t.id),
            kritis_dilaporkan=lapor, revisi=h.revisi,
        )
        for h, t, kat, ni, nv, nval, lapor in rows
    ]


async def daftar_kerja(db: AsyncSession, tahap: str) -> list[OrderKerja]:
    aktif = exists().where(LabOrderItem.id == Hasil.order_item_id, LabOrderItem.status == "AKTIF")
    jumlah = {}
    for oid, st, n in await db.execute(
        select(Hasil.order_id, Hasil.status, func.count()).join(LabOrder, LabOrder.id == Hasil.order_id)
        .where(LabOrder.status.in_(("DITERIMA", "PROSES", "VERIFIKASI")), aktif)
        .group_by(Hasil.order_id, Hasil.status)
    ):
        jumlah.setdefault(oid, {})[st] = n
    kritis = {}
    for oid, lapor in await db.execute(
        select(Hasil.order_id, exists().where(NilaiKritisLapor.hasil_id == Hasil.id))
        .where(Hasil.order_id.in_(list(jumlah)), Hasil.flag.in_(KRITIS))
    ):
        kritis.setdefault(oid, []).append(lapor)

    def cocok(j: dict) -> bool:
        if tahap == "isi":
            return bool(j.get("KOSONG") or j.get("DRAFT"))
        if tahap == "verifikasi":
            return bool(j.get("DRAFT")) and not j.get("KOSONG")
        return bool(j.get("VERIFIKASI"))

    ids = [oid for oid, j in jumlah.items() if cocok(j)]
    if not ids:
        return []
    rows = await db.execute(
        select(LabOrder, Pasien.nama, Pasien.no_rm).join(Pasien, Pasien.id == LabOrder.pasien_id)
        .where(LabOrder.id.in_(ids))
    )
    hasil = [
        OrderKerja(id=o.id, no_lab=o.no_lab, status=o.status, prioritas=o.prioritas, tgl_order=o.tgl_order,
                   pasien_nama=n, no_rm=rm, jumlah=Jumlah(**jumlah[o.id]), ada_kritis=o.id in kritis,
                   kritis_belum_lapor=not all(kritis.get(o.id, [True])))
        for o, n, rm in rows
    ]
    hasil.sort(key=lambda x: (not x.kritis_belum_lapor, x.prioritas != "CITO", x.tgl_order))
    return hasil
