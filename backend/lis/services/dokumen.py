"""Dokumen hasil final dan verifikasi keasliannya (temuan audit T7).

Isi dokumen adalah potret hasil yang tervalidasi saat dicetak. Kode acak 128-bit dipasang sebagai QR.
Halaman verifikasi publik membandingkan potret itu dengan isi sekarang: bila hasil sudah dikoreksi,
dokumen lama dinyatakan DIGANTI.
"""
import hashlib
import json
import secrets

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.models import DokumenHasil, Hasil, User
from lis.services.hasil import baris_hasil
from lis.services.order import muat_detail


def samarkan_nama(nama: str) -> str:
    return " ".join(k[:2] + "*" * max(len(k) - 2, 0) for k in nama.split())


async def potret(db: AsyncSession, order_id: int) -> dict | None:
    """Isi dokumen untuk order yang seluruh hasilnya tervalidasi; None bila belum final."""
    o = await muat_detail(db, order_id)
    baris = await baris_hasil(db, order_id)
    if not baris or any(b.status != "VALIDASI" for b in baris):
        return None
    validator = (await db.execute(
        select(User.nama, User.no_sip).join(Hasil, Hasil.validated_by == User.id)
        .where(Hasil.order_id == order_id).order_by(Hasil.validated_at.desc()).limit(1))).one()
    from lis.api.pengaturan import semua

    return {
        "rs_nama": (await semua(db))["rs_nama"],
        "no_lab": o.no_lab,
        "tgl_order": o.tgl_order.date().isoformat(),
        "pasien": {"nama": samarkan_nama(o.pasien.nama), "jk": o.pasien.jk, "tahun_lahir": o.pasien.tgl_lahir.year},
        "hasil": [{"kode": b.kode, "nama": b.nama, "nilai": b.nilai, "satuan": b.satuan, "flag": b.flag,
                   "revisi": b.revisi} for b in baris],
        "validator": {"nama": validator.nama, "no_sip": validator.no_sip},
    }


def _hash(isi: dict) -> str:
    return hashlib.sha256(json.dumps(isi, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


async def terbitkan(db: AsyncSession, order_id: int, user: User) -> DokumenHasil | None:
    """Dokumen untuk isi sekarang; dibuat sekali per isi (cetak ulang memakai kode yang sama)."""
    isi = await potret(db, order_id)
    if isi is None:
        return None
    h = _hash(isi)
    ada = (await db.execute(select(DokumenHasil).where(DokumenHasil.order_id == order_id,
                                                       DokumenHasil.hash_isi == h))).scalar_one_or_none()
    if ada:
        return ada
    d = DokumenHasil(order_id=order_id, kode=secrets.token_urlsafe(18), hash_isi=h, isi=isi, dibuat_oleh=user.id)
    db.add(d)
    await db.flush()
    return d


async def periksa(db: AsyncSession, kode: str) -> dict | None:
    d = (await db.execute(select(DokumenHasil).where(DokumenHasil.kode == kode))).scalar_one_or_none()
    if d is None:
        return None
    sekarang = await potret(db, d.order_id)
    berlaku = sekarang is not None and _hash(sekarang) == d.hash_isi
    return {"status": "BERLAKU" if berlaku else "DIGANTI", "diterbitkan": d.dibuat_at, "isi": d.isi}
