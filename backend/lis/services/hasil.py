from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import exists, func, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from lis.core.audit import catat_audit
from lis.core.errors import AturanDilanggar, TidakDitemukan, TidakValid
from lis.core.waktu import tanggal_lokal
from lis.services.wa_gateway import MultiWAGateway
from lis.models import (
    Alat, Dokter, InstrumentMessage, Hasil, HasilRiwayat, LabKategori, LabOrder, LabOrderItem, LabTest, NilaiKritisLapor, Pasien,
    PemberitahuanRevisi, Spesimen, SpesimenTipe, Unit, User,
)
from lis.models.kritis import JadwalJaga
from lis.schemas.hasil import HasilBaris, HasilInput, Jumlah, OrderKerja, Sebelumnya
from lis.services.flag import hitung_flag, parse_number
from lis.services.inventory import otomatis as inv_otomatis
from lis.services.order import ambil_order
from lis.services.rujukan import pilih_rujukan, umur_hari
from lis.services.rumus import RumusTidakValid, evaluasi_rumus

TERKUNCI = ("VERIFIKASI", "VALIDASI")
KRITIS = ("LL", "HH")
VIA_LISAN = ("TELEPON", "LANGSUNG")

# Laporan nilai kritis berlaku untuk nilai yang dilaporkan. Bila nilainya berubah (hasil ulang, input ulang, koreksi),
# nilai baru harus dilaporkan lagi; kembali ke nilai yang sudah pernah dilaporkan tidak perlu lapor ulang.
dilapor = exists().where(NilaiKritisLapor.hasil_id == Hasil.id, NilaiKritisLapor.nilai == Hasil.nilai)


async def _doktor_wa_jaga(db: AsyncSession) -> str | None:
    """Nomor WA dokter jaga hari ini (posisi JAGA), lalu cadangan (CADANGAN).
    Semua bagian WA bergantung ke sini; jika tidak ada jadwal aktif, kembali None."""
    hari = date.today()
    stmt = (
        select(JadwalJaga)
        .where(JadwalJaga.tanggal == hari, JadwalJaga.aktif.is_(True))
        .order_by(JadwalJaga.posisi == "JAGA", JadwalJaga.id)
    )
    jadwal = (await db.execute(stmt)).scalars().all()
    for j in jadwal:
        u = await db.get(User, j.user_id)
        if u and u.wa_phone:
            return u.wa_phone
    return None


def cek_read_back(lapor) -> None:
    """Laporan lisan (telepon/langsung) wajib dibacakan ulang oleh penerima (read back)."""
    if lapor.via in VIA_LISAN and lapor.read_back is not True:
        raise AturanDilanggar("READ_BACK_WAJIB", "Laporan lewat telepon atau langsung wajib dibacakan ulang oleh "
                              "penerima (read back). Minta penerima mengulang nilainya, lalu centang read back.")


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
    sekarang = datetime.now(timezone.utc)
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


async def hitung_ulang_flag_pasien(db: AsyncSession, pasien_id: int, user: User) -> int:
    """Data pasien (jenis kelamin/tanggal lahir) diubah: hitung ulang rujukan dan flag hasil yang belum divalidasi.
    Hasil terverifikasi yang flag/rujukannya berubah dikembalikan ke DRAFT supaya diverifikasi ulang.
    Hasil tervalidasi tidak disentuh (perubahan lewat koreksi dokter). Mengembalikan jumlah hasil yang berubah."""
    await db.flush()
    berubah = 0
    for o in (await db.execute(select(LabOrder).where(LabOrder.pasien_id == pasien_id, LabOrder.status != "BATAL")
                               .with_for_update())).scalars():
        k = await konteks(db, o)
        kembali = False
        for h, t in await _hasil_order(db, o.id, kunci=True):
            if h.status not in ("DRAFT", "VERIFIKASI") or h.nilai is None or t.tipe_hasil not in ("NUMERIK", "HITUNG"):
                continue
            lama = (h.flag, h.rujukan_teks)
            await terapkan_nilai(db, k, h, t, h.nilai)
            if (h.flag, h.rujukan_teks) == lama:
                continue
            berubah += 1
            status_lama = h.status
            if h.status == "VERIFIKASI":
                h.status, h.verified_by, h.verified_at = "DRAFT", None, None
                kembali = True
            db.add(riwayat(h, h.nilai, status_lama, f"Flag dihitung ulang karena data pasien diubah "
                                                    f"({lama[0] or '-'} -> {h.flag or '-'})", user))
        if kembali and o.status == "VERIFIKASI":
            o.status = "PROSES"
    if berubah:
        await catat_audit(db, user.id, "HITUNG_ULANG_FLAG", "pasien", pasien_id, {"jumlah": berubah})
    return berubah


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
    tabung = {s.id: s for s in (await db.execute(select(Spesimen).where(Spesimen.order_id == o.id))).scalars()}
    belum = {}
    for e in entri:
        h, t = peta[e.hasil_id]
        s = tabung.get(h.spesimen_id)
        if e.nilai is not None and e.nilai.strip() and e.nilai.strip() != (h.nilai or "") and s is not None \
                and s.status != "DITERIMA":
            belum.setdefault(s.barcode, []).append(t.kode)
    if belum:
        rinci = "; ".join(f"tabung {bc} untuk {', '.join(kode)}" for bc, kode in belum.items())
        raise AturanDilanggar("TABUNG_BELUM_DITERIMA", f"Sampel belum diterima di lab: {rinci}. Scan tabung di menu "
                              "Penerimaan dulu, baru isi hasil.", kode_tes=[x for v in belum.values() for x in v])
    k = await konteks(db, o)
    sekarang = datetime.now(timezone.utc)
    butuh_alasan, mustahil, dikonfirmasi, terisi = [], [], [], []
    for e in entri:
        h, t = peta[e.hasil_id]
        if t.tipe_hasil == "HITUNG":
            raise TidakValid("NILAI_TIDAK_VALID", f"{t.kode} dihitung otomatis dari rumus dan tidak bisa diisi manual.")
        lama, status_lama = h.nilai, h.status
        await terapkan_nilai(db, k, h, t, e.nilai)
        if h.nilai != lama and h.nilai_numerik is not None and _di_luar_batas(t, h.nilai_numerik):
            (dikonfirmasi if e.konfirmasi else mustahil).append((t, h.nilai))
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
        if status_lama == "KOSONG" and h.nilai is not None:
            terisi.append(h)
    if mustahil:
        rinci = "; ".join(f"{t.kode} {n} (batas {_angka(t.batas_mustahil_min)}–{_angka(t.batas_mustahil_max)} {t.satuan or ''})".rstrip()
                          for t, n in mustahil)
        raise AturanDilanggar("KONFIRMASI_NILAI", f"Nilai di luar batas yang mungkin: {rinci}. Periksa salah ketik; "
                              "bila memang benar, konfirmasi.", kode_tes=[t.kode for t, _ in mustahil])
    if dikonfirmasi:
        await catat_audit(db, user.id, "NILAI_DI_LUAR_BATAS", "lab_order", o.id,
                          {"no_lab": o.no_lab, "kode": [t.kode for t, _ in dikonfirmasi]})
    if butuh_alasan:
        raise AturanDilanggar("ALASAN_WAJIB", "Hasil dari alat atau dari analis lain diubah. Isi alasan perubahan.",
                              kode_tes=butuh_alasan)
    await hitung_ulang(db, k, baris, user)
    await perbarui_status_order_hasil(db, o)
    for h in terisi:  # stok reagen; tidak pernah menahan hasil (docs/12-inventory.md)
        await inv_otomatis.aman(db, lambda h=h: inv_otomatis.hasil_terisi(db, h, user_id=user.id))
    await db.flush()


def _angka(v: Decimal | None) -> str:
    return "" if v is None else f"{v.normalize():f}"


def _di_luar_batas(t: LabTest, v: Decimal) -> bool:
    return ((t.batas_mustahil_min is not None and v < t.batas_mustahil_min)
            or (t.batas_mustahil_max is not None and v > t.batas_mustahil_max))


def _delta(t: LabTest, h: Hasil, s: Sebelumnya | None) -> bool:
    """Selisih relatif terhadap hasil tervalidasi sebelumnya (dalam delta_hari) melebihi delta_persen."""
    if not t.delta_persen or h.nilai_numerik is None or s is None or s.waktu is None:
        return False
    if s.waktu < datetime.now(timezone.utc) - timedelta(days=t.delta_hari):
        return False
    p = parse_number(s.nilai or "")
    if p is None or p[0] == 0:
        return False
    return abs(h.nilai_numerik - p[0]) / abs(p[0]) * 100 > t.delta_persen


async def baris_hasil(db: AsyncSession, order_id: int) -> list[HasilBaris]:
    o = await ambil_order(db, order_id)
    ui, uv, uval = aliased(User), aliased(User), aliased(User)
    lewat = (Hasil.nilai.is_not(None) & (Hasil.input_at - Spesimen.waktu_ambil
                                         > func.make_interval(0, 0, 0, 0, SpesimenTipe.stabilitas_jam)))
    rows = (await db.execute(
        select(Hasil, LabTest, LabKategori.nama, ui.nama, uv.nama, uval.nama, dilapor, func.coalesce(lewat, False))
        .join(LabTest, LabTest.id == Hasil.test_id).join(LabKategori, LabKategori.id == LabTest.kategori_id)
        .outerjoin(Spesimen, Spesimen.id == Hasil.spesimen_id)
        .outerjoin(SpesimenTipe, SpesimenTipe.id == Spesimen.spesimen_tipe_id)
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
            delta=_delta(t, h, sebelum.get(t.id)),
            kritis_dilaporkan=lapor, revisi=h.revisi, lewat_stabilitas=lwt,
        )
        for h, t, kat, ni, nv, nval, lapor, lwt in rows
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
    kritis: dict[int, list[bool]] = {}
    sejak: dict[int, datetime] = {}  # nilai kritis belum dilapor paling lama per order
    for oid, lapor, waktu in await db.execute(
        select(Hasil.order_id, dilapor, Hasil.input_at)
        .where(Hasil.order_id.in_(list(jumlah)), Hasil.flag.in_(KRITIS))
    ):
        kritis.setdefault(oid, []).append(lapor)
        if not lapor and waktu and (oid not in sejak or waktu < sejak[oid]):
            sejak[oid] = waktu
    from lis.api.pengaturan import angka

    batas = await angka(db, "batas_lapor_kritis_menit")
    sekarang = datetime.now(timezone.utc)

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
                   kritis_belum_lapor=not all(kritis.get(o.id, [True])),
                   kritis_menit=int((sekarang - sejak[o.id]).total_seconds() // 60) if o.id in sejak else None)
        for o, n, rm in rows
    ]
    for x in hasil:
        x.kritis_terlambat = x.kritis_menit is not None and x.kritis_menit >= batas
    hasil.sort(key=lambda x: (not x.kritis_terlambat, not x.kritis_belum_lapor, x.prioritas != "CITO", x.tgl_order))
    return hasil


async def peringatan(db: AsyncSession) -> dict:
    """Ringkasan untuk banner eskalasi (temuan audit T9 dan T8)."""
    from lis.api.pengaturan import angka

    batas = await angka(db, "batas_lapor_kritis_menit")
    belum = (select(Hasil.input_at).join(LabOrder, LabOrder.id == Hasil.order_id)
             .where(Hasil.flag.in_(KRITIS), Hasil.status != "KOSONG", LabOrder.status != "BATAL",
                    ~dilapor).subquery())
    jml, telat = (await db.execute(select(
        func.count(), func.count().filter(belum.c.input_at <= func.now() - func.make_interval(0, 0, 0, 0, 0, batas))
    ).select_from(belum))).one()
    revisi = (await db.execute(select(func.count()).select_from(PemberitahuanRevisi)
                               .where(PemberitahuanRevisi.disampaikan_at.is_(None)))).scalar()
    from lis.api.alat import hidup

    pesan_alat = (await db.execute(select(func.count()).select_from(InstrumentMessage).where(
        InstrumentMessage.perlu_tindakan, InstrumentMessage.ditangani_at.is_(None)))).scalar()
    denyut = (await db.execute(select(Alat.status_waktu).where(Alat.aktif.is_(True)))).scalars().all()
    return {"kritis_belum_lapor": jml, "kritis_terlambat": telat, "batas_menit": batas,
            "revisi_belum_disampaikan": revisi, "pesan_alat_perlu_tindakan": pesan_alat,
            "layanan_alat_mati": bool(denyut) and not any(hidup(w) for w in denyut)}


async def daftar_revisi(db: AsyncSession) -> list[dict]:
    pengoreksi = aliased(User)
    rows = await db.execute(
        select(PemberitahuanRevisi, LabOrder.no_lab, Pasien.nama, Dokter.nama, Unit.nama, LabTest.kode, LabTest.nama,
               pengoreksi.nama)
        .join(LabOrder, LabOrder.id == PemberitahuanRevisi.order_id).join(Pasien, Pasien.id == LabOrder.pasien_id)
        .join(Hasil, Hasil.id == PemberitahuanRevisi.hasil_id).join(LabTest, LabTest.id == Hasil.test_id)
        .join(pengoreksi, pengoreksi.id == PemberitahuanRevisi.dikoreksi_oleh)
        .outerjoin(Dokter, Dokter.id == LabOrder.dokter_pengirim_id).outerjoin(Unit, Unit.id == LabOrder.unit_id)
        .where(PemberitahuanRevisi.disampaikan_at.is_(None)).order_by(PemberitahuanRevisi.dikoreksi_at))
    return [{"id": r.id, "order_id": r.order_id, "no_lab": no_lab, "pasien_nama": pn, "dokter_pengirim": dn, "unit": un,
             "kode": kode, "nama": nama, "nilai_lama": r.nilai_lama, "nilai_baru": r.nilai_baru, "alasan": r.alasan,
             "dikoreksi_oleh": kn, "dikoreksi_at": r.dikoreksi_at}
            for r, no_lab, pn, dn, un, kode, nama, kn in rows]


async def sampaikan_revisi(db: AsyncSession, id: int, data, user: User) -> None:
    r = await db.get(PemberitahuanRevisi, id, with_for_update=True)
    if r is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Pemberitahuan revisi tidak ditemukan.")
    if r.disampaikan_at is not None:
        raise AturanDilanggar("SUDAH_DISAMPAIKAN", "Revisi ini sudah dicatat tersampaikan.")
    r.disampaikan_ke, r.via, r.keterangan = data.disampaikan_ke.strip(), data.via, (data.keterangan or "").strip() or None
    r.petugas_id, r.disampaikan_at = user.id, datetime.now(timezone.utc)
    no_lab = (await db.get(LabOrder, r.order_id)).no_lab
    await catat_audit(db, user.id, "SAMPAIKAN_REVISI", "pemberitahuan_revisi", r.id, {"no_lab": no_lab, "via": data.via})


# ------------------------------------------------------------------ verifikasi s.d. koreksi
async def _ambil_hasil(db: AsyncSession, ids: list[int]) -> tuple[LabOrder, list[tuple[Hasil, LabTest]]]:
    """Kunci order lalu hasil yang diminta. Semua hasil harus milik satu order."""
    oids = set((await db.execute(select(Hasil.order_id).where(Hasil.id.in_(ids)))).scalars())
    if not oids:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Hasil tidak ditemukan.")
    if len(oids) > 1:
        raise TidakValid("BEDA_ORDER", "Hasil yang dipilih harus dari satu order.")
    o = await ambil_order(db, oids.pop(), kunci=True)
    baris = [(h, t) for h, t in await _hasil_order(db, o.id, kunci=True) if h.id in set(ids)]
    if len(baris) != len(set(ids)):
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Hasil tidak ditemukan.")
    return o, baris


def _wajib_status(baris, status: str, aksi: str) -> None:
    salah = [t.kode for h, t in baris if h.status != status]
    if salah:
        raise AturanDilanggar("STATUS_TIDAK_SESUAI", f"Hanya hasil berstatus {status} yang bisa {aksi}: "
                              f"{', '.join(salah)}. Muat ulang halaman.", kode_tes=salah)


async def _sudah_dilapor(db: AsyncSession, h: Hasil) -> bool:
    """Nilai yang tersimpan sekarang sudah pernah dilaporkan."""
    return (await db.execute(select(exists().where(
        NilaiKritisLapor.hasil_id == h.id, NilaiKritisLapor.nilai == h.nilai)))).scalar()


async def _status_semua(db: AsyncSession, order_id: int) -> set[str]:
    return set((await db.execute(select(Hasil.status).where(Hasil.order_id == order_id))).scalars())


async def _pemisahan_tugas(db: AsyncSession, o: LabOrder, baris, kolom: str, tahap: str, user: User) -> None:
    """Temuan audit T1: verifikator != penginput, validator != verifikator.
    Pengecualian (lab kecil, satu petugas) hanya lewat pengaturan, dan setiap pemakaiannya diaudit."""
    from lis.api.pengaturan import angka

    sendiri = [t.kode for h, t in baris if getattr(h, kolom) == user.id]
    if not sendiri:
        return
    if await angka(db, "izinkan_tanpa_pemisahan_tugas") != 1:
        siapa = "mengisi" if tahap == "VERIFIKASI" else "memverifikasi"
        raise AturanDilanggar(
            "PEMISAHAN_TUGAS",
            f"Anda sendiri yang {siapa} {', '.join(sendiri)}. {tahap.capitalize()} harus dilakukan orang lain.",
            kode_tes=sendiri)
    await catat_audit(db, user.id, "TANPA_PEMISAHAN_TUGAS", "lab_order", o.id,
                      {"no_lab": o.no_lab, "tahap": tahap, "jumlah": len(sendiri)})


async def verifikasi(db: AsyncSession, ids: list[int], user: User, delta_ditinjau: bool = False) -> int:
    o, baris = await _ambil_hasil(db, ids)
    _wajib_status(baris, "DRAFT", "diverifikasi")
    await _pemisahan_tugas(db, o, baris, "input_by", "VERIFIKASI", user)
    delta = [b.kode for b in await baris_hasil(db, o.id) if b.id in set(ids) and b.delta]
    if delta and not delta_ditinjau:
        raise AturanDilanggar("DELTA_CHECK", f"Hasil berubah jauh dari pemeriksaan sebelumnya: {', '.join(delta)}. "
                              "Tinjau sampel dan kondisi klinis sebelum verifikasi.", kode_tes=delta)
    belum = [t.kode for h, t in baris if h.flag in KRITIS and not await _sudah_dilapor(db, h)]
    if belum:
        raise AturanDilanggar("KRITIS_BELUM_DILAPOR", f"Laporkan nilai kritis dulu sebelum verifikasi: {', '.join(belum)}.",
                              kode_tes=belum)
    sekarang = datetime.now(timezone.utc)
    for h, _ in baris:
        h.status, h.verified_by, h.verified_at = "VERIFIKASI", user.id, sekarang
        db.add(riwayat(h, h.nilai, "DRAFT", None, user))
    await catat_audit(db, user.id, "VERIFIKASI_HASIL", "lab_order", o.id,
                      {"no_lab": o.no_lab, "jumlah": len(baris), **({"delta": delta} if delta else {})})
    await db.flush()
    if (await _status_semua(db, o.id)) <= {"VERIFIKASI", "VALIDASI"}:
        o.status = "VERIFIKASI"
    return o.id


async def lapor_kritis(db: AsyncSession, hasil_id: int, data, user: User) -> int:
    o, [(h, t)] = await _ambil_hasil(db, [hasil_id])
    if h.flag not in KRITIS:
        raise AturanDilanggar("BUKAN_KRITIS", f"{t.kode} bukan nilai kritis.")
    cek_read_back(data)
    payload = data.model_dump(exclude_none=True)
    lapor = NilaiKritisLapor(hasil_id=h.id, petugas_id=user.id, nilai=h.nilai,
                            wa_status="TERKIRIM" if payload.get("via") == "WA" else None,
                            **payload)
    db.add(lapor)
    await catat_audit(db, user.id, "LAPOR_KRITIS", "hasil", h.id, {"no_lab": o.no_lab, "kode": t.kode})

    # Trigger WA notification hanya bila laporan via WA (jangan gagalkan laporan bila WA gagal)
    if payload.get("via") == "WA":
        try:
            from lis.core.config import get_settings

            settings = get_settings()
            pn = (await db.execute(
                select(Pasien.nama).where(Pasien.id == o.pasien_id)
            )).scalar_one_or_none()
            gateway = MultiWAGateway(
                base_url=settings.wa_gateway_url,
                api_key=settings.wa_api_key,
                profile_id=settings.wa_profile_id
            )
            nomor_dokter = await _doktor_wa_jaga(db)
            if not nomor_dokter:
                nomor_dokter = settings.nomor_dokter_e164()
            msg = f"LIS: Nilai Kritis! {o.no_lab} ({pn or '-'}) - {t.kode}: {h.nilai} {h.satuan}. Balas SETUJU atau ULANG."
            wa_resp = await gateway.send_message(nomor_dokter, msg)
            lapor.wa_phone = nomor_dokter
            # Respons MultiWA: {"success": true, "data": {"messageId": "...", ...}}
            if isinstance(wa_resp, dict):
                data_resp = wa_resp.get("data") if isinstance(wa_resp.get("data"), dict) else {}
                mid = data_resp.get("messageId") or wa_resp.get("messageId")
            else:
                mid = None
            lapor.wa_message_id = str(mid) if mid else None
        except Exception as e:
            # Jangan gagalkan laporan meski WA gagal
            print(f"Gagal kirim WA kritis: {e}")

    return o.id


async def validasi(db: AsyncSession, ids: list[int], user: User) -> int:
    o, baris = await _ambil_hasil(db, ids)
    _wajib_status(baris, "VERIFIKASI", "divalidasi")
    await _pemisahan_tugas(db, o, baris, "verified_by", "VALIDASI", user)
    from lis.services.qc import cek_sebelum_validasi

    await cek_sebelum_validasi(db, baris)
    sekarang = datetime.now(timezone.utc)
    for h, _ in baris:
        h.status, h.validated_by, h.validated_at = "VALIDASI", user.id, sekarang
        db.add(riwayat(h, h.nilai, "VERIFIKASI", None, user))
    await catat_audit(db, user.id, "VALIDASI_HASIL", "lab_order", o.id, {"no_lab": o.no_lab, "jumlah": len(baris)})
    await db.flush()
    if (await _status_semua(db, o.id)) == {"VALIDASI"}:
        o.status, o.tgl_selesai = "SELESAI", sekarang
    return o.id


async def kembalikan(db: AsyncSession, hasil_id: int, alasan: str, user: User) -> int:
    o, baris = await _ambil_hasil(db, [hasil_id])
    _wajib_status(baris, "VERIFIKASI", "dikembalikan")
    h, t = baris[0]
    h.status, h.verified_by, h.verified_at = "DRAFT", None, None
    db.add(riwayat(h, h.nilai, "VERIFIKASI", alasan, user))
    await catat_audit(db, user.id, "KEMBALIKAN_HASIL", "hasil", h.id, {"no_lab": o.no_lab, "kode": t.kode})
    if o.status == "VERIFIKASI":
        o.status = "PROSES"
    return o.id


async def koreksi(db: AsyncSession, hasil_id: int, nilai: str, alasan: str, lapor, user: User) -> int:
    """Koreksi hasil tervalidasi oleh dokter Sp.PK: nilai baru langsung tervalidasi ulang, revisi+1.
    Parameter HITUNG yang memakai nilai ini ikut dikoreksi."""
    o, [(h, t)] = await _ambil_hasil(db, [hasil_id])
    _wajib_status([(h, t)], "VALIDASI", "dikoreksi")
    if t.tipe_hasil == "HITUNG":
        raise TidakValid("NILAI_TIDAK_VALID", f"{t.kode} dihitung otomatis. Koreksi komponennya.")
    k = await konteks(db, o)
    sekarang = datetime.now(timezone.utc)

    async def _terapkan(hh: Hasil, tt: LabTest, nilai_baru: str | None) -> bool:
        lama = hh.nilai
        await terapkan_nilai(db, k, hh, tt, nilai_baru)
        if hh.nilai == lama:
            return False
        if hh.flag in KRITIS and not await _sudah_dilapor(db, hh):
            if lapor is None:
                raise AturanDilanggar("KRITIS_BELUM_DILAPOR", f"Nilai baru {tt.kode} kritis. Sertakan laporan nilai kritis.",
                                      kode_tes=[tt.kode])
            cek_read_back(lapor)
            db.add(NilaiKritisLapor(hasil_id=hh.id, petugas_id=user.id, nilai=hh.nilai,
                                    **lapor.model_dump(exclude_none=True)))
        hh.revisi += 1
        hh.validated_by, hh.validated_at = user.id, sekarang
        db.add(riwayat(hh, lama, "VALIDASI", alasan, user))
        await catat_audit(db, user.id, "KOREKSI_HASIL", "hasil", hh.id, {"no_lab": o.no_lab, "kode": tt.kode})
        return True

    nilai_lama = h.nilai
    if not await _terapkan(h, t, nilai):
        raise AturanDilanggar("TIDAK_ADA_PERUBAHAN", "Nilai koreksi sama dengan nilai sekarang.")
    db.add(PemberitahuanRevisi(order_id=o.id, hasil_id=h.id, nilai_lama=nilai_lama, nilai_baru=h.nilai, alasan=alasan,
                               dikoreksi_oleh=user.id))
    semua = await _hasil_order(db, o.id, kunci=True)
    angka = {tt.kode: hh.nilai_numerik for hh, tt in semua if hh.nilai_numerik is not None}
    for hh, tt in semua:
        if tt.tipe_hasil == "HITUNG" and tt.rumus and hh.status == "VALIDASI":
            try:
                v = evaluasi_rumus(tt.rumus, angka)
            except RumusTidakValid:
                v = None
            if v is not None:
                await _terapkan(hh, tt, format_angka(v, tt.desimal))
    return o.id


async def daftar_riwayat(db: AsyncSession, hasil_id: int) -> list[dict]:
    if await db.get(Hasil, hasil_id) is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Hasil tidak ditemukan.")
    rows = await db.execute(
        select(HasilRiwayat, User.nama).join(User, User.id == HasilRiwayat.user_id)
        .where(HasilRiwayat.hasil_id == hasil_id).order_by(HasilRiwayat.waktu.desc(), HasilRiwayat.id.desc()))
    return [{"waktu": r.waktu, "nilai_lama": r.nilai_lama, "nilai_baru": r.nilai_baru, "status_lama": r.status_lama,
             "status_baru": r.status_baru, "alasan": r.alasan, "user_nama": nama} for r, nama in rows]
