"""Menyimpan hasil alat ke tabel hasil. Port dari LabService.saveSpecimen (src/services/labService.js).

Aturan nilai, format desimal, dan flag memakai fungsi yang sama dengan input manual (lis.services.hasil),
sehingga hasil dari alat dan dari ketikan analis tidak pernah berbeda perlakuan. Tambahan dibanding versi Node
(semuanya demi akurasi; yang ditolak tidak pernah ditulis dan pesannya ditandai "perlu tindakan"):
  - nilai di luar batas mustahil, nilai bukan angka, dan dua nilai berbeda untuk satu parameter tidak disimpan;
  - barcode tabung lain (mis. tabung serum di alat hematologi) tidak mengisi parameter tabung EDTA;
  - barcode harus persis barcode tabung, no lab, atau no order yang terdaftar (tabung "-09" yang tidak ada tidak
    diterjemahkan ke ordernya);
  - spesimen yang ditolak, tabung yang belum diterima di lab, dan order yang batal tidak diisi;
  - hasil terverifikasi tidak ditimpa, dan bila alat mengirim nilai berbeda, pesannya ditandai.
"""
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.alat.pesan import PesanAlat, SpesimenAlat
from lis.alat.profil import Profil, profil_untuk
from lis.core.errors import TidakValid
from lis.models import (
    Alat,
    AlatTestMap,
    Hasil,
    HasilRiwayat,
    InstrumentMessage,
    LabOrder,
    LabTest,
    Pasien,
    Role,
    Spesimen,
    SpesimenTipe,
    User,
)
from lis.services.flag import parse_number
from lis.services.hasil import (
    TERKUNCI,
    _angka,
    _di_luar_batas,
    _hasil_order,
    format_angka,
    hitung_ulang,
    konteks,
    perbarui_status_order_hasil,
    terapkan_nilai,
)
from lis.services.inventory import otomatis as inv_otomatis

USERNAME_SISTEM = "interface"
NAMA_SISTEM = "Interface alat (sistem)"
STATUS_LEWATI = {"X": "alat menandai tidak bisa diperiksa", "I": "hasil masih diproses alat",
                 "D": "alat menghapus hasil ini", "W": "alat menandai hasil ini salah"}
FLAG_ALAT = {"N": "N", "L": "L", "H": "H", "LL": "LL", "HH": "HH", "<": "L", ">": "H", "A": "A", "AA": "A"}


async def user_sistem(db: AsyncSession) -> User:
    """Penginput hasil alat. Akun nonaktif tanpa password: tidak bisa dipakai masuk."""
    u = (await db.execute(select(User).where(User.username == USERNAME_SISTEM))).scalar_one_or_none()
    if u is None:
        role_id = (await db.execute(select(Role.id).where(Role.kode == "ANALIS"))).scalar_one()
        u = User(username=USERNAME_SISTEM, nama=NAMA_SISTEM, password_hash="!", role_id=role_id, aktif=False)
        db.add(u)
        await db.flush()
    return u


def flag_alat(f: str | None) -> str | None:
    return FLAG_ALAT.get(re.split(r"[\\^~]", (f or "").upper())[0].strip())


@dataclass
class Temuan:
    order: LabOrder | None = None
    spesimen: Spesimen | None = None
    cocok: str = ""


async def cari_order(db: AsyncSession, kandidat: list[str]) -> Temuan:
    """Barcode tabung (mis. 2612130001-01) -> order + tabungnya. Bila alat hanya kirim no lab/no order, cari order.

    Hanya kecocokan persis. Barcode tabung yang tidak terdaftar (mis. 2612130001-09) tidak dipotong menjadi no lab:
    tabung itu tidak pernah dicetak untuk order ini, jadi hasilnya tidak boleh masuk ke pasien tersebut."""
    for k in kandidat:
        k = k.strip()
        if not k:
            continue
        s = (await db.execute(select(Spesimen).where(Spesimen.barcode == k))).scalar_one_or_none()
        if s is not None:
            return Temuan(await db.get(LabOrder, s.order_id), s, k)
        o = (await db.execute(select(LabOrder).where(
            or_(LabOrder.no_lab == k, LabOrder.no_order == k)).limit(1))).scalar_one_or_none()
        if o is not None:
            return Temuan(o, None, k)
    return Temuan()


async def peta_alat(db: AsyncSession, alat_id: int) -> dict[str, AlatTestMap]:
    rows = (await db.execute(select(AlatTestMap).where(AlatTestMap.alat_id == alat_id))).scalars()
    return {m.kode_alat.strip().upper(): m for m in rows}


def _kali_faktor(nilai: str, faktor: Decimal | None) -> str:
    if faktor is None or faktor == 1:
        return nilai
    p = parse_number(nilai)
    if p is None:
        return nilai
    return f"{p[1]}{_angka(p[0] * faktor)}"


def _tampilan(t: LabTest, nilai: str) -> str:
    """Nilai seperti yang akan tersimpan, untuk dibandingkan dengan hasil yang sudah terkunci."""
    p = parse_number(nilai) if t.tipe_hasil in ("NUMERIK", "HITUNG") else None
    return format_angka(p[0], t.desimal, p[1]) if p else nilai


def _belum_diterima(s: Spesimen) -> str:
    if s.status == "DITOLAK":
        return f"tabung {s.barcode} sudah ditolak; hasil tidak disimpan"
    return f"tabung {s.barcode} belum diterima di lab; scan di menu Penerimaan lalu proses ulang pesan ini"


def _rincian(sp: SpesimenAlat) -> dict:
    return {"barcode": sp.barcode or None, "kandidat": sp.kandidat, "order_id": None, "no_lab": None,
            "status": "OK", "tersimpan": [], "dilewati": [], "diabaikan": 0, "tindakan": False}


async def simpan_spesimen(db: AsyncSession, alat: Alat, profil: Profil, sp: SpesimenAlat, sistem: User) -> dict:
    """Isi hasil satu spesimen. Mengembalikan rincian untuk log pesan. Tidak commit."""
    r = _rincian(sp)

    def lewati(kode: str, alasan: str, tindakan: bool) -> None:
        r["dilewati"].append({"kode": kode, "alasan": alasan, "tindakan": tindakan})

    tm = await cari_order(db, sp.kandidat)
    if tm.order is None:
        r.update(status="TIDAK_DIKENAL", tindakan=True)
        return r
    o = (await db.execute(select(LabOrder).where(LabOrder.id == tm.order.id).with_for_update())).scalar_one()
    r.update(order_id=o.id, no_lab=o.no_lab, barcode=tm.cocok)
    if o.status == "BATAL":
        r.update(status="DITOLAK", tindakan=True)
        lewati("*", "order sudah dibatalkan", True)
        return r
    if tm.spesimen is not None and tm.spesimen.status == "DITOLAK":
        r.update(status="DITOLAK", tindakan=True)
        lewati("*", f"spesimen {tm.spesimen.barcode} sudah ditolak ({tm.spesimen.alasan_tolak or 'tanpa alasan'})", True)
        return r
    if tm.spesimen is not None and tm.spesimen.status != "DITERIMA":
        r.update(status="DITOLAK", tindakan=True)
        lewati("*", _belum_diterima(tm.spesimen), True)
        return r

    tabung = {s.id: s for s in (await db.execute(select(Spesimen).where(Spesimen.order_id == o.id))).scalars()}
    peta = await peta_alat(db, alat.id)
    baris = await _hasil_order(db, o.id, kunci=True)
    per_tes = {t.id: (h, t) for h, t in baris}

    # 1. Cocokkan kode alat -> pemeriksaan; kumpulkan dulu supaya nilai ganda bisa dideteksi.
    pilih: dict[int, tuple[str, str, AlatTestMap, object]] = {}
    ganda: dict[int, set[str]] = {}
    for x in sp.hasil:
        kode = x.kode[0] if x.kode else "?"
        if profil.diabaikan(x.kode, x.tipe):
            r["diabaikan"] += 1
            continue
        m = next((peta[k.upper()] for k in x.kode if k.upper() in peta), None)
        if m is None:
            lewati(kode, "kode alat belum dipetakan", False)
            continue
        if m.test_id not in per_tes:
            lewati(kode, "tidak dipesan di order ini", False)
            continue
        st = x.status.strip().upper()[:1]
        if st in STATUS_LEWATI:
            lewati(kode, STATUS_LEWATI[st], st != "I")
            continue
        nilai = _kali_faktor(x.nilai.strip(), m.faktor)
        if m.test_id in pilih and pilih[m.test_id][1] != nilai:
            ganda.setdefault(m.test_id, {pilih[m.test_id][1]}).add(nilai)
        pilih[m.test_id] = (kode, nilai, m, x)
    for tid, nilai in ganda.items():
        kode = pilih.pop(tid)[0]
        lewati(kode, f"alat mengirim dua nilai berbeda ({', '.join(sorted(nilai))}); periksa ulang sampel", True)

    # 2. Tulis nilai dengan aturan yang sama seperti input manual.
    k = await konteks(db, o)
    sekarang = datetime.now(timezone.utc)
    run = inv_otomatis.tanda_run([x.waktu for x in sp.hasil],
                                 [(x.kode[0] if x.kode else "?", x.nilai.strip()) for x in sp.hasil])
    ditulis: list[tuple[Hasil, bool]] = []
    for tid, (kode, nilai, m, x) in pilih.items():
        h, t = per_tes[tid]
        if t.tipe_hasil == "HITUNG":
            lewati(kode, f"{t.kode} dihitung LIS dari rumus", False)
            continue
        if tm.spesimen is not None and h.spesimen_id is not None and h.spesimen_id != tm.spesimen.id:
            asal = await db.get(Spesimen, h.spesimen_id)
            lewati(kode, f"barcode tabung lain: {t.kode} diperiksa dari tabung {asal.barcode}, "
                         f"bukan {tm.spesimen.barcode}", True)
            continue
        sid = h.spesimen_id or (tm.spesimen.id if tm.spesimen is not None else None)
        if sid is not None and tabung[sid].status != "DITERIMA":
            lewati(kode, _belum_diterima(tabung[sid]), True)
            continue
        if sid is None and o.status in ("ORDER", "SAMPLING"):
            lewati(kode, "sampel order ini belum diterima di lab; scan tabung di menu Penerimaan lalu proses ulang "
                         "pesan ini", True)
            continue
        if not nilai:
            lewati(kode, "nilai kosong", False)
            continue
        if h.status in TERKUNCI:
            baru = _tampilan(t, nilai)
            if baru == h.nilai:
                lewati(kode, f"sama dengan hasil yang sudah {h.status.lower()}", False)
            else:
                lewati(kode, f"sudah {h.status.lower()} ({h.nilai}), nilai baru dari alat {baru} tidak ditimpa; "
                             "pakai koreksi hasil bila perlu", True)
            ditulis.append((h, False))  # hasil tidak ditimpa, tapi run baru tetap memakai reagen
            continue
        lama, status_lama = h.nilai, h.status
        simpan = (h.nilai, h.nilai_numerik, h.flag, h.satuan, h.rujukan_teks)
        try:
            await terapkan_nilai(db, k, h, t, nilai)
        except TidakValid as e:
            h.nilai, h.nilai_numerik, h.flag, h.satuan, h.rujukan_teks = simpan
            lewati(kode, f"nilai '{nilai}' tidak bisa dipakai: {e.pesan}", True)
            continue
        if h.nilai_numerik is not None and _di_luar_batas(t, h.nilai_numerik):
            h.nilai, h.nilai_numerik, h.flag, h.satuan, h.rujukan_teks = simpan
            lewati(kode, f"nilai {nilai} di luar batas yang mungkin ({_angka(t.batas_mustahil_min)}–"
                         f"{_angka(t.batas_mustahil_max)}); periksa sampel, bila benar isi manual", True)
            continue
        h.flag = h.flag or flag_alat(x.flag)
        h.satuan = h.satuan or (x.satuan[:30] or None)
        h.rujukan_teks = h.rujukan_teks or (x.rujukan[:100] or None)
        if tm.spesimen is not None and h.spesimen_id is None:
            h.spesimen_id = tm.spesimen.id
        h.status, h.sumber, h.alat_id, h.input_by, h.input_at = "DRAFT", "ALAT", alat.id, sistem.id, sekarang
        ditulis.append((h, status_lama == "KOSONG"))
        if lama is not None and lama != h.nilai:
            db.add(HasilRiwayat(hasil_id=h.id, nilai_lama=lama, nilai_baru=h.nilai, status_lama=status_lama,
                                status_baru="DRAFT", alasan=f"Hasil ulang dari alat {alat.nama}", user_id=sistem.id))
        r["tersimpan"].append({"kode": kode, "test": t.kode, "nilai": h.nilai, "flag": h.flag,
                               "berubah": lama is not None and lama != h.nilai})

    if tm.spesimen is not None and r["tersimpan"]:
        from lis.services.spesimen import lewat_stabilitas, umur_jam

        tipe = await db.get(SpesimenTipe, tm.spesimen.spesimen_tipe_id)
        if lewat_stabilitas(tm.spesimen, tipe):
            lewati("*", f"peringatan: sampel diperiksa {umur_jam(tm.spesimen):.0f} jam setelah diambil, lewat batas "
                        f"stabilitas {tipe.nama} ({tipe.stabilitas_jam} jam); hasil disimpan, tinjau sebelum verifikasi",
                   True)
    if r["tersimpan"]:
        await hitung_ulang(db, k, baris, sistem)
        await perbarui_status_order_hasil(db, o)
    elif any(x["alasan"] == "kode alat belum dipetakan" for x in r["dilewati"]):
        lewati("*", "tidak ada hasil yang tersimpan: lengkapi mapping kode alat", True)
    spesimen_id = tm.spesimen.id if tm.spesimen is not None else None
    for h, pertama in ditulis:  # stok reagen; kirim ulang tidak memotong dua kali (docs/12-inventory.md)
        await inv_otomatis.aman(db, lambda h=h, pertama=pertama: inv_otomatis.hasil_dari_alat(
            db, h, alat_id=alat.id, spesimen_id=spesimen_id, run=run, pertama=pertama, user_id=sistem.id))
    r["tindakan"] = any(x["tindakan"] for x in r["dilewati"])
    await db.flush()
    return r


def ringkas(rincian: list[dict]) -> str:
    bagian = []
    for r in rincian:
        bc = r["barcode"] or "(tanpa barcode)"
        if r["status"] == "TIDAK_DIKENAL":
            bagian.append(f"{bc}: barcode tidak dikenal")
            continue
        teks = f"{bc}: {len(r['tersimpan'])} tersimpan"
        masalah = [f"{x['kode']} ({x['alasan']})" for x in r["dilewati"] if x["tindakan"]]
        if r["status"] == "GAGAL":
            teks += f"; gagal: {r.get('galat', '')}"
        if masalah:
            teks += "; perlu tindakan: " + ", ".join(masalah)
        bagian.append(teks)
    return " | ".join(bagian)[:255]


async def proses_pesan(db: AsyncSession, alat: Alat, msg: InstrumentMessage, pesan: PesanAlat) -> list[dict]:
    """Simpan semua spesimen dalam pesan; tiap spesimen di savepoint sendiri. Memperbarui status pesan. Tidak commit."""
    profil = profil_untuk(alat.profil, alat.protokol)
    sistem = await user_sistem(db)
    rincian = []
    for sp in [s for s in pesan.spesimen if s.hasil]:
        try:
            async with db.begin_nested():
                rincian.append(await simpan_spesimen(db, alat, profil, sp, sistem))
        except Exception as e:  # satu spesimen gagal tidak boleh menggagalkan spesimen lain
            g = _rincian(sp)
            g.update(status="GAGAL", tindakan=True, galat=str(e)[:200])
            rincian.append(g)
    msg.rincian = rincian
    msg.barcode = ((rincian[0]["barcode"] if rincian else None)
                   or next((s.barcode for s in pesan.spesimen), None)
                   or next((q.barcode for q in pesan.query), None) or None)
    if msg.barcode:
        msg.barcode = msg.barcode[:30]
    if not rincian:
        msg.status_parse, msg.perlu_tindakan = "OK", False
        msg.error_msg = "host query" if pesan.query else "pesan tanpa hasil"
    else:
        semua_asing = all(r["status"] == "TIDAK_DIKENAL" for r in rincian)
        msg.status_parse = "TIDAK_DIKENAL" if semua_asing else "OK"
        msg.perlu_tindakan = any(r["tindakan"] for r in rincian)
        msg.error_msg = ringkas(rincian) or None
    if not msg.perlu_tindakan:
        msg.ditangani_at = msg.ditangani_oleh = msg.catatan_tindakan = None
    await db.flush()
    return rincian


async def daftar_kerja(db: AsyncSession, alat: Alat, kandidat: list[str]) -> dict:
    """Host query: kode tes alat yang harus diperiksa untuk barcode ini (yang belum terverifikasi)."""
    tm = await cari_order(db, kandidat)
    hasil = {"barcode": tm.cocok or (kandidat[0] if kandidat else ""), "ditemukan": False, "kode": [], "pasien": None}
    if tm.order is None or tm.order.status == "BATAL":
        return hasil
    if tm.spesimen is not None and tm.spesimen.status != "DITERIMA":
        return hasil  # tabung ditolak atau belum discan di Penerimaan: jangan beri alat daftar kerja
    tabung = {s.id: s.status for s in
              (await db.execute(select(Spesimen).where(Spesimen.order_id == tm.order.id))).scalars()}
    p = await db.get(Pasien, tm.order.pasien_id)
    hasil["pasien"] = {"no_rm": p.no_rm, "nama": p.nama, "jk": p.jk, "tgl_lahir": p.tgl_lahir}
    peta: dict[int, str] = {}
    for kode, tid in sorted((m.kode_alat, m.test_id) for m in (await peta_alat(db, alat.id)).values()):
        peta.setdefault(tid, kode)
    kode = []
    for h, t in sorted(await _hasil_order(db, tm.order.id), key=lambda x: (x[1].urutan_cetak, x[1].id)):
        if h.status not in ("KOSONG", "DRAFT") or t.id not in peta:
            continue
        if tm.spesimen is not None and h.spesimen_id not in (None, tm.spesimen.id):
            continue
        if h.spesimen_id is not None and tabung.get(h.spesimen_id) != "DITERIMA":
            continue
        if h.spesimen_id is None and tm.order.status in ("ORDER", "SAMPLING"):
            continue
        if peta[t.id] not in kode:
            kode.append(peta[t.id])
    hasil.update(ditemukan=bool(kode), kode=kode)
    return hasil
