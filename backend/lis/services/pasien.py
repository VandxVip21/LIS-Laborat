from datetime import date

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.errors import AturanDilanggar
from lis.core.waktu import hari_ini
from lis.models import LabOrder, Pasien, User
from lis.services.penomoran import format_no_rm_luar, nomor_berikutnya


def umur_teks(tgl_lahir: date, pada: date) -> str:
    bulan = (pada.year - tgl_lahir.year) * 12 + pada.month - tgl_lahir.month
    if pada.day < tgl_lahir.day:
        bulan -= 1
    th, bl = divmod(bulan, 12)
    if th:
        return f"{th} th {bl} bl"
    if bl:
        y, m = divmod(tgl_lahir.month - 1 + bl, 12)
        try:
            awal = tgl_lahir.replace(year=tgl_lahir.year + y, month=m + 1)
        except ValueError:  # mis. 31 -> bulan 30 hari
            awal = date(tgl_lahir.year + y, m + 2, 1) if m < 11 else date(tgl_lahir.year + y + 1, 1, 1)
        return f"{bl} bl {(pada - awal).days} hr"
    return f"{(pada - tgl_lahir).days} hr"


def nama_normal(kolom):
    return func.lower(func.regexp_replace(func.trim(kolom), r"\s+", " ", "g"))


async def cari_mirip(db: AsyncSession, nama: str, tgl_lahir: date, nik: str | None) -> list[Pasien]:
    """Pasien aktif (belum digabung) dengan NIK sama, atau nama (abaikan besar-kecil dan spasi) + tanggal lahir sama."""
    syarat = [(nama_normal(Pasien.nama) == nama_normal(func.cast(nama, Pasien.nama.type))) & (Pasien.tgl_lahir == tgl_lahir)]
    if nik:
        syarat.append(Pasien.nik == nik)
    return list((await db.execute(select(Pasien).where(or_(*syarat), Pasien.digabung_ke.is_(None))
                                  .order_by(Pasien.id).limit(10))).scalars())


async def daftar_pasien(db: AsyncSession, data, user: User) -> Pasien:
    if not data.konfirmasi_baru:
        mirip = await cari_mirip(db, data.nama, data.tgl_lahir, data.nik)
        if mirip:
            sama_nik = data.nik and any(p.nik == data.nik for p in mirip)
            raise AturanDilanggar(
                "PASIEN_MIRIP", ("NIK ini sudah terdaftar" if sama_nik else "Sudah ada pasien dengan nama dan tanggal "
                                 "lahir yang sama") + ". Pakai data pasien yang ada bila orangnya sama; daftarkan baru "
                "hanya bila memang orang lain.",
                mirip=[{"id": p.id, "no_rm": p.no_rm, "nama": p.nama, "jk": p.jk, "tgl_lahir": p.tgl_lahir.isoformat()}
                       for p in mirip])
    d = data.model_dump(exclude={"luar", "konfirmasi_baru"})
    if not d.get("no_rm"):
        d["no_rm"] = format_no_rm_luar(hari_ini(), await nomor_berikutnya(db, "PASIEN_LUAR", hari_ini()))
    elif (await db.execute(select(Pasien.id).where(Pasien.no_rm == d["no_rm"]))).first():
        raise AturanDilanggar("NO_RM_DIPAKAI", f"No. RM {d['no_rm']} sudah terdaftar atas pasien lain.")
    p = Pasien(**d)
    db.add(p)
    await db.flush()
    await catat_audit(db, user.id, "DAFTAR_PASIEN", "pasien", p.id)
    return p


async def kemungkinan_ganda(db: AsyncSession) -> list[list[Pasien]]:
    """Kelompok pasien aktif yang NIK-nya sama, atau nama + tanggal lahirnya sama."""
    aktif = Pasien.digabung_ke.is_(None)
    nama = nama_normal(Pasien.nama)
    sama_nama = select(nama, Pasien.tgl_lahir).where(aktif).group_by(nama, Pasien.tgl_lahir).having(func.count() > 1)
    sama_nik = select(Pasien.nik).where(aktif, Pasien.nik.is_not(None)).group_by(Pasien.nik).having(func.count() > 1)
    calon = list((await db.execute(select(Pasien).where(aktif, or_(
        Pasien.nik.in_(sama_nik), func.row(nama, Pasien.tgl_lahir).in_(sama_nama))).order_by(Pasien.id))).scalars())
    induk = {p.id: p.id for p in calon}

    def akar(i: int) -> int:
        while induk[i] != i:
            i = induk[i]
        return i

    pertama: dict[tuple, int] = {}
    for p in calon:
        for kunci in (("nama", " ".join(p.nama.lower().split()), p.tgl_lahir), ("nik", p.nik)):
            if kunci[-1] is None:
                continue
            if kunci in pertama:
                induk[akar(p.id)] = akar(pertama[kunci])
            else:
                pertama[kunci] = p.id
    kelompok: dict[int, list[Pasien]] = {}
    for p in calon:
        kelompok.setdefault(akar(p.id), []).append(p)
    return [g for g in kelompok.values() if len(g) > 1]


async def gabung(db: AsyncSession, dari_id: int, ke_id: int, alasan: str, user: User) -> Pasien:
    from lis.core.errors import TidakDitemukan

    if dari_id == ke_id:
        raise AturanDilanggar("PASIEN_SAMA", "Pilih dua pasien yang berbeda.")
    dari = await db.get(Pasien, dari_id, with_for_update=True)
    ke = await db.get(Pasien, ke_id, with_for_update=True)
    if dari is None or ke is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Pasien tidak ditemukan.")
    if dari.digabung_ke is not None or ke.digabung_ke is not None:
        raise AturanDilanggar("SUDAH_DIGABUNG", "Salah satu pasien sudah digabung ke pasien lain.")
    n = (await db.execute(update(LabOrder).where(LabOrder.pasien_id == dari.id).values(pasien_id=ke.id))).rowcount
    for kolom in ("nik", "ihs_number", "alamat", "no_hp"):  # lengkapi data yang kosong di pasien utama
        if getattr(ke, kolom) is None and getattr(dari, kolom) is not None:
            setattr(ke, kolom, getattr(dari, kolom))
    dari.digabung_ke = ke.id
    await catat_audit(db, user.id, "GABUNG_PASIEN", "pasien", ke.id,
                      {"dari": dari.id, "dari_no_rm": dari.no_rm, "ke_no_rm": ke.no_rm, "order": n, "alasan": alasan})
    return ke
