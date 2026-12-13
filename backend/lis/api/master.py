from dataclasses import dataclass, field

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from lis.core.audit import catat_audit
from lis.core.auth import butuh_peran, pengguna_aktif
from lis.core.db import get_db
from lis.core.errors import AturanDilanggar, TidakDitemukan
from lis.models import (
    Alat, AlatTestMap, Dokter, LabKategori, LabTest, LabTestPanel, NilaiRujukan, Penjamin, SpesimenTipe, Unit, User,
)
from lis.schemas import master as sk
from lis.services.rumus import RumusTidakValid, kode_dalam_rumus

router = APIRouter(prefix="/master", tags=["master"])
admin = butuh_peran("ADMIN")


@dataclass
class Entitas:
    nama: str
    model: type
    baca: type[BaseModel]
    tulis: type[BaseModel]
    cari: tuple[str, ...]
    urut: tuple[str, ...] = ("id",)
    ekstra: dict = field(default_factory=dict)


ENTITAS = [
    Entitas("dokter", Dokter, sk.DokterBaca, sk.DokterTulis, ("kode", "nama"), ("nama",)),
    Entitas("unit", Unit, sk.UnitBaca, sk.UnitTulis, ("kode", "nama"), ("nama",)),
    Entitas("penjamin", Penjamin, sk.PenjaminBaca, sk.PenjaminTulis, ("kode", "nama"), ("nama",)),
    Entitas("kategori", LabKategori, sk.KategoriBaca, sk.KategoriTulis, ("nama",), ("urutan", "nama")),
    Entitas("spesimen-tipe", SpesimenTipe, sk.SpesimenTipeBaca, sk.SpesimenTipeTulis, ("kode", "nama"), ("kode",)),
    Entitas("alat", Alat, sk.AlatBaca, sk.AlatTulis, ("nama", "merk"), ("id",)),
]


def _parsial(model: type[BaseModel]) -> type[BaseModel]:
    """Versi semua-opsional dari skema tulis, untuk PUT parsial."""
    from pydantic import create_model

    return create_model(f"{model.__name__}Ubah", **{n: (f.annotation | None, None) for n, f in model.model_fields.items()})


def _pasang(e: Entitas, r: APIRouter = router, penulis=admin, awalan: str = "") -> None:
    """Pasang CRUD standar satu entitas master. Dipakai juga oleh master inventory (lis.api.inventory)."""
    Ubah = _parsial(e.tulis)

    @r.get(f"/{e.nama}", response_model=list[e.baca], name=f"{awalan}daftar_{e.nama}")
    async def daftar(q: str | None = None, db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
        stmt = select(e.model).order_by(*(getattr(e.model, k) for k in e.urut)).limit(500)
        if q:
            stmt = stmt.where(or_(*(getattr(e.model, k).ilike(f"%{q}%") for k in e.cari)))
        return (await db.execute(stmt)).scalars().all()

    @r.get(f"/{e.nama}/{{id}}", response_model=e.baca, name=f"{awalan}ambil_{e.nama}")
    async def ambil(id: int, db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
        return await _ambil(db, e.model, id)

    @r.post(f"/{e.nama}", response_model=e.baca, status_code=201, name=f"{awalan}buat_{e.nama}")
    async def buat(data: e.tulis, db: AsyncSession = Depends(get_db), u: User = Depends(penulis)):  # type: ignore[valid-type]
        obj = e.model(**data.model_dump())
        db.add(obj)
        await db.flush()
        await catat_audit(db, u.id, "UBAH_MASTER", e.model.__tablename__, obj.id, {"entitas": e.nama, "id": obj.id})
        await db.commit()
        return obj

    @r.put(f"/{e.nama}/{{id}}", response_model=e.baca, name=f"{awalan}ubah_{e.nama}")
    async def ubah(id: int, data: Ubah, db: AsyncSession = Depends(get_db), u: User = Depends(penulis)):  # type: ignore[valid-type]
        obj = await _ambil(db, e.model, id)
        for k, v in data.model_dump(exclude_unset=True).items():
            setattr(obj, k, v)
        await catat_audit(db, u.id, "UBAH_MASTER", e.model.__tablename__, obj.id, {"entitas": e.nama, "id": obj.id})
        await db.commit()
        return obj


async def _ambil(db: AsyncSession, model: type, id: int):
    obj = await db.get(model, id)
    if obj is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Data tidak ditemukan.")
    return obj


for _e in ENTITAS:
    _pasang(_e)


# ---------------------------------------------------------------- pemeriksaan
async def _anggota(db: AsyncSession, panel_ids: list[int]) -> dict[int, list[sk.Anggota]]:
    if not panel_ids:
        return {}
    t = aliased(LabTest)
    rows = await db.execute(
        select(LabTestPanel.panel_id, t.id, t.kode, t.nama, LabTestPanel.urutan)
        .join(t, t.id == LabTestPanel.test_id)
        .where(LabTestPanel.panel_id.in_(panel_ids))
        .order_by(LabTestPanel.panel_id, LabTestPanel.urutan, t.id)
    )
    hasil: dict[int, list[sk.Anggota]] = {}
    for pid, tid, kode, nama, urutan in rows:
        hasil.setdefault(pid, []).append(sk.Anggota(test_id=tid, kode=kode, nama=nama, urutan=urutan))
    return hasil


async def _baca_pemeriksaan(db: AsyncSession, tes: list[LabTest]) -> list[sk.PemeriksaanBaca]:
    agt = await _anggota(db, [t.id for t in tes if t.is_panel])
    return [
        sk.PemeriksaanBaca.model_validate(
            {**{c: getattr(t, c) for c in sk.PemeriksaanTulis.model_fields}, "id": t.id,
             "kategori_nama": t.kategori.nama, "spesimen_kode": t.spesimen_tipe.kode if t.spesimen_tipe else None,
             "anggota": agt.get(t.id, [])}
        )
        for t in tes
    ]


async def _validasi_pemeriksaan(db: AsyncSession, t: LabTest) -> None:
    if t.tipe_hasil == "HITUNG":
        try:
            kode = kode_dalam_rumus(t.rumus or "")
        except RumusTidakValid as ex:
            raise AturanDilanggar("RUMUS_TIDAK_VALID", str(ex)) from ex
        ada = set((await db.execute(select(LabTest.kode).where(LabTest.kode.in_(kode)))).scalars())
        hilang = sorted(kode - ada) + ([t.kode] if t.kode in kode else [])
        if hilang:
            raise AturanDilanggar("RUMUS_TIDAK_VALID", f"Kode di rumus tidak dikenal atau merujuk diri sendiri: {', '.join(hilang)}")
    if t.tipe_hasil == "PILIHAN" and not [p for p in (t.pilihan_hasil or "").split("|") if p.strip()]:
        raise AturanDilanggar("PILIHAN_KOSONG", "Isi pilihan hasil, dipisah tanda |, mis. Negatif|Positif.")


@router.get("/pemeriksaan", response_model=list[sk.PemeriksaanBaca])
async def daftar_pemeriksaan(q: str | None = None, aktif: bool | None = None, db: AsyncSession = Depends(get_db),
                             _=Depends(pengguna_aktif)):
    stmt = select(LabTest).order_by(LabTest.urutan_cetak, LabTest.kode).limit(1000)
    if q:
        stmt = stmt.where(or_(LabTest.kode.ilike(f"%{q}%"), LabTest.nama.ilike(f"%{q}%")))
    if aktif is not None:
        stmt = stmt.where(LabTest.aktif == aktif)
    return await _baca_pemeriksaan(db, list((await db.execute(stmt)).scalars()))


@router.get("/pemeriksaan/{id}", response_model=sk.PemeriksaanBaca)
async def ambil_pemeriksaan(id: int, db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    return (await _baca_pemeriksaan(db, [await _ambil(db, LabTest, id)]))[0]


@router.post("/pemeriksaan", response_model=sk.PemeriksaanBaca, status_code=201)
async def buat_pemeriksaan(data: sk.PemeriksaanTulis, db: AsyncSession = Depends(get_db), u: User = Depends(admin)):
    t = LabTest(**data.model_dump())
    await _validasi_pemeriksaan(db, t)
    db.add(t)
    await db.flush()
    await catat_audit(db, u.id, "UBAH_MASTER", "lab_test", t.id, {"entitas": "pemeriksaan", "id": t.id})
    await db.commit()
    await db.refresh(t)
    return (await _baca_pemeriksaan(db, [t]))[0]


@router.put("/pemeriksaan/{id}", response_model=sk.PemeriksaanBaca)
async def ubah_pemeriksaan(id: int, data: _parsial(sk.PemeriksaanTulis), db: AsyncSession = Depends(get_db),  # type: ignore[valid-type]
                           u: User = Depends(admin)):
    t = await _ambil(db, LabTest, id)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(t, k, v)
    await _validasi_pemeriksaan(db, t)
    await catat_audit(db, u.id, "UBAH_MASTER", "lab_test", t.id, {"entitas": "pemeriksaan", "id": t.id})
    await db.commit()
    await db.refresh(t)
    return (await _baca_pemeriksaan(db, [t]))[0]


@router.put("/pemeriksaan/{id}/panel", response_model=list[sk.Anggota])
async def ganti_panel(id: int, data: list[sk.AnggotaTulis], db: AsyncSession = Depends(get_db),
                      u: User = Depends(admin)):
    panel = await _ambil(db, LabTest, id)
    if not panel.is_panel:
        raise AturanDilanggar("PANEL_TIDAK_VALID", f"{panel.kode} bukan panel.")
    ids = [a.test_id for a in data]
    anggota = {t.id: t for t in (await db.execute(select(LabTest).where(LabTest.id.in_(ids)))).scalars()}
    if len(set(ids)) != len(ids) or set(ids) != set(anggota) or any(t.is_panel for t in anggota.values()):
        raise AturanDilanggar("PANEL_TIDAK_VALID", "Anggota panel harus pemeriksaan tunggal, tidak ganda, dan bukan panel.")
    await db.execute(delete(LabTestPanel).where(LabTestPanel.panel_id == id))
    db.add_all(LabTestPanel(panel_id=id, test_id=a.test_id, urutan=a.urutan) for a in data)
    await catat_audit(db, u.id, "UBAH_MASTER", "lab_test_panel", id, {"entitas": "panel", "id": id})
    await db.commit()
    return (await _anggota(db, [id])).get(id, [])


@router.get("/pemeriksaan/{id}/rujukan", response_model=list[sk.RujukanBaca])
async def daftar_rujukan(id: int, db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    return (await db.execute(
        select(NilaiRujukan).where(NilaiRujukan.test_id == id).order_by(NilaiRujukan.jk, NilaiRujukan.umur_min_hari)
    )).scalars().all()


@router.put("/pemeriksaan/{id}/rujukan", response_model=list[sk.RujukanBaca])
async def ganti_rujukan(id: int, data: list[sk.RujukanTulis], db: AsyncSession = Depends(get_db),
                        u: User = Depends(admin)):
    await _ambil(db, LabTest, id)
    if any(r.umur_min_hari > r.umur_max_hari for r in data):
        raise AturanDilanggar("RUJUKAN_TIDAK_VALID", "Umur minimum lebih besar dari umur maksimum.")
    await db.execute(delete(NilaiRujukan).where(NilaiRujukan.test_id == id))
    db.add_all(NilaiRujukan(test_id=id, **r.model_dump()) for r in data)
    await catat_audit(db, u.id, "UBAH_MASTER", "nilai_rujukan", id, {"entitas": "rujukan", "id": id})
    await db.commit()
    return await daftar_rujukan(id, db)


# ---------------------------------------------------------------- mapping alat
@router.get("/alat/{id}/mapping", response_model=list[sk.MappingBaca])
async def daftar_mapping(id: int, db: AsyncSession = Depends(get_db), _=Depends(pengguna_aktif)):
    rows = await db.execute(
        select(AlatTestMap, LabTest.kode).join(LabTest, LabTest.id == AlatTestMap.test_id)
        .where(AlatTestMap.alat_id == id).order_by(AlatTestMap.kode_alat)
    )
    return [sk.MappingBaca(kode_alat=m.kode_alat, test_id=m.test_id, faktor=m.faktor, test_kode=k) for m, k in rows]


@router.put("/alat/{id}/mapping", response_model=list[sk.MappingBaca])
async def ganti_mapping(id: int, data: list[sk.MappingTulis], db: AsyncSession = Depends(get_db),
                        u: User = Depends(admin)):
    await _ambil(db, Alat, id)
    kode = [m.kode_alat for m in data]
    if len(set(kode)) != len(kode):
        raise AturanDilanggar("MAPPING_GANDA", "Kode alat yang sama muncul lebih dari sekali.")
    await db.execute(delete(AlatTestMap).where(AlatTestMap.alat_id == id))
    db.add_all(AlatTestMap(alat_id=id, **m.model_dump()) for m in data)
    await catat_audit(db, u.id, "UBAH_MASTER", "alat_test_map", id, {"entitas": "mapping", "id": id})
    await db.commit()
    return await daftar_mapping(id, db)
