"""QC harian dan penahan validasi (temuan audit T2)."""
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.core.errors import AturanDilanggar, TidakDitemukan
from lis.core.waktu import hari_ini
from lis.models import Alat, LabTest, QcHasil, QcMaterial, User
from lis.services.inventory import otomatis as inv_otomatis
from lis.services.order import rentang_hari
from lis.services.westgard import evaluasi


def _aktif(m: QcMaterial) -> bool:
    return m.aktif and (m.tgl_expired is None or m.tgl_expired >= hari_ini())


async def _status_hari_ini(db: AsyncSession, material_ids: list[int]) -> dict[int, str]:
    """Status QC terakhir hari ini per material (hasil terakhir yang berlaku)."""
    awal, akhir = rentang_hari(hari_ini())
    rows = await db.execute(
        select(QcHasil.qc_material_id, QcHasil.status).where(QcHasil.qc_material_id.in_(material_ids),
                                                             QcHasil.waktu >= awal, QcHasil.waktu < akhir)
        .order_by(QcHasil.qc_material_id, QcHasil.waktu.desc(), QcHasil.id.desc()))
    hasil: dict[int, str] = {}
    for mid, st in rows:
        hasil.setdefault(mid, st)
    return hasil


async def daftar_material(db: AsyncSession) -> list[dict]:
    rows = (await db.execute(select(QcMaterial, LabTest.kode, LabTest.nama, Alat.nama)
                             .join(LabTest, LabTest.id == QcMaterial.test_id).join(Alat, Alat.id == QcMaterial.alat_id)
                             .order_by(LabTest.kode, QcMaterial.level))).all()
    status = await _status_hari_ini(db, [m.id for m, *_ in rows])
    return [{**{c: getattr(m, c) for c in ("id", "alat_id", "test_id", "nama_kontrol", "no_lot", "level", "target_mean",
                                           "target_sd", "tgl_expired", "aktif")},
             "test_kode": kode, "test_nama": nama, "alat_nama": alat, "status_hari_ini": status.get(m.id)}
            for m, kode, nama, alat in rows]


async def input_hasil(db: AsyncSession, data, user: User) -> QcHasil:
    m = await db.get(QcMaterial, data.qc_material_id)
    if m is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Material QC tidak ditemukan.")
    if not m.aktif:
        raise AturanDilanggar("QC_NONAKTIF", "Material QC ini sudah dinonaktifkan.")
    if not _aktif(m):
        raise AturanDilanggar("QC_KEDALUWARSA", f"Material {m.nama_kontrol} lot {m.no_lot} sudah kedaluwarsa. Pakai lot baru.")
    if not (data.tindakan or "").strip() and (await _status_hari_ini(db, [m.id])).get(m.id) == "DITOLAK":
        raise AturanDilanggar("TINDAKAN_WAJIB", "QC terakhir hari ini ditolak. Tulis tindakan yang sudah dilakukan "
                                                "(mis. kalibrasi ulang, ganti reagen) sebelum mengulang kontrol.")
    z = ((data.nilai - m.target_mean) / m.target_sd).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    lama = [float(x) for x in (await db.execute(
        select(QcHasil.z_score).where(QcHasil.qc_material_id == m.id, QcHasil.z_score.is_not(None))
        .order_by(QcHasil.waktu.desc(), QcHasil.id.desc()).limit(9))).scalars()]
    awal, akhir = rentang_hari(hari_ini())
    lain: dict[int, float] = {}
    for mid, zz in await db.execute(
        select(QcHasil.qc_material_id, QcHasil.z_score).join(QcMaterial, QcMaterial.id == QcHasil.qc_material_id)
        .where(QcMaterial.test_id == m.test_id, QcMaterial.alat_id == m.alat_id, QcMaterial.level != m.level,
               QcHasil.z_score.is_not(None), QcHasil.waktu >= awal, QcHasil.waktu < akhir)
        .order_by(QcHasil.qc_material_id, QcHasil.waktu.desc(), QcHasil.id.desc())):
        lain.setdefault(mid, float(zz))
    status, aturan = evaluasi(float(z), lama, list(lain.values()))
    h = QcHasil(qc_material_id=m.id, nilai=data.nilai, z_score=z, aturan_westgard=aturan, status=status,
                tindakan=(data.tindakan or "").strip() or None, user_id=user.id)
    db.add(h)
    await db.flush()
    await catat_audit(db, user.id, "INPUT_QC", "qc_hasil", h.id, {"material": m.id, "status": status, "aturan": aturan})
    await inv_otomatis.aman(db, lambda: inv_otomatis.qc_dicatat(db, h, m, user.id))  # kontrol dan reagen terpakai
    return h


async def hasil_pasien_terdampak(db: AsyncSession, qc_id: int) -> list[dict]:
    """Hasil pasien pemeriksaan yang sama (alat sama atau input manual) sejak QC terakhir yang lulus sebelum QC
    yang ditolak ini: kandidat untuk ditinjau ulang atau diperiksa ulang (CLSI C24)."""
    from lis.models import Hasil, LabOrder, Pasien

    q = await db.get(QcHasil, qc_id)
    if q is None:
        raise TidakDitemukan("TIDAK_DITEMUKAN", "Hasil QC tidak ditemukan.")
    m = await db.get(QcMaterial, q.qc_material_id)
    sejak = (await db.execute(
        select(QcHasil.waktu).join(QcMaterial, QcMaterial.id == QcHasil.qc_material_id)
        .where(QcMaterial.test_id == m.test_id, QcMaterial.alat_id == m.alat_id,
               QcHasil.status.in_(("DITERIMA", "PERINGATAN")), QcHasil.waktu < q.waktu)
        .order_by(QcHasil.waktu.desc()).limit(1))).scalar()
    if sejak is None:
        sejak = rentang_hari(hari_ini())[0]
    rows = await db.execute(
        select(Hasil, LabOrder.no_lab, Pasien.nama, LabTest.kode)
        .join(LabOrder, LabOrder.id == Hasil.order_id).join(Pasien, Pasien.id == LabOrder.pasien_id)
        .join(LabTest, LabTest.id == Hasil.test_id)
        .where(Hasil.test_id == m.test_id, (Hasil.alat_id == m.alat_id) | Hasil.alat_id.is_(None),
               Hasil.nilai.is_not(None), Hasil.input_at > sejak, LabOrder.status != "BATAL")
        .order_by(Hasil.input_at))
    return [{"hasil_id": h.id, "order_id": h.order_id, "no_lab": no_lab, "pasien_nama": nama, "kode": kode,
             "nilai": h.nilai, "flag": h.flag, "status": h.status, "input_at": h.input_at}
            for h, no_lab, nama, kode in rows]


async def riwayat(db: AsyncSession, material_id: int, batas: int = 60) -> list[dict]:
    rows = await db.execute(select(QcHasil, User.nama).join(User, User.id == QcHasil.user_id)
                            .where(QcHasil.qc_material_id == material_id)
                            .order_by(QcHasil.waktu.desc(), QcHasil.id.desc()).limit(batas))
    return [{"id": h.id, "qc_material_id": h.qc_material_id, "nilai": h.nilai, "z_score": h.z_score,
             "aturan_westgard": h.aturan_westgard, "status": h.status, "tindakan": h.tindakan, "user_nama": n,
             "waktu": h.waktu} for h, n in rows]


async def cek_sebelum_validasi(db: AsyncSession, baris) -> None:
    """Tolak validasi bila pemeriksaan yang punya material QC aktif belum lulus QC hari ini."""
    from lis.api.pengaturan import angka

    if await angka(db, "wajib_qc") != 1:
        return
    tes = {t.id: t.kode for _, t in baris}
    material = [m for m in (await db.execute(select(QcMaterial).where(QcMaterial.test_id.in_(list(tes))))).scalars()
                if _aktif(m)]
    if not material:
        return
    status = await _status_hari_ini(db, [m.id for m in material])
    belum, tolak = [], []
    for m in material:
        st = status.get(m.id)
        if st is None:
            belum.append(f"{tes[m.test_id]} ({m.nama_kontrol} {m.level})")
        elif st == "DITOLAK":
            tolak.append(f"{tes[m.test_id]} ({m.nama_kontrol} {m.level})")
    if belum or tolak:
        bagian = []
        if belum:
            bagian.append(f"QC hari ini belum diinput: {', '.join(belum)}")
        if tolak:
            bagian.append(f"QC hari ini ditolak: {', '.join(tolak)}")
        kode = sorted({tes[m.test_id] for m in material if status.get(m.id) in (None, "DITOLAK")})
        raise AturanDilanggar("QC_BELUM_LULUS", ". ".join(bagian) + ". Hasil pasien belum boleh dikeluarkan.", kode_tes=kode)
