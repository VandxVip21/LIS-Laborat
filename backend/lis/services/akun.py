"""Akun yang lama tidak dipakai dinonaktifkan otomatis (pengaturan batas_akun_tidak_aktif_hari).

Patokan "terakhir aktif" = yang paling baru dari login terakhir, saat diaktifkan lagi oleh admin, dan saat dibuat.
Akun ADMIN tidak pernah dinonaktifkan otomatis supaya lab tidak terkunci tanpa admin; tinjau manual di Pengguna.
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from lis.core.audit import catat_audit
from lis.models import Role, Sesi, User

USERNAME_SISTEM = "interface"


def terakhir_aktif():
    return func.greatest(User.terakhir_login, User.aktif_sejak, User.created_at)


async def batas_waktu(db: AsyncSession) -> tuple[int, datetime]:
    from lis.api.pengaturan import angka

    hari = await angka(db, "batas_akun_tidak_aktif_hari")
    return hari, datetime.now(timezone.utc) - timedelta(days=hari)


async def kedaluwarsa(db: AsyncSession, user: User) -> bool:
    """Akun ini sudah melewati batas tidak aktif dan bukan ADMIN."""
    if user.peran == "ADMIN" or user.username == USERNAME_SISTEM:
        return False
    _, batas = await batas_waktu(db)
    patokan = max(x for x in (user.terakhir_login, user.aktif_sejak, user.created_at) if x is not None)
    return patokan < batas


async def nonaktifkan(db: AsyncSession, user: User, hari: int) -> None:
    user.aktif = False
    await db.execute(delete(Sesi).where(Sesi.user_id == user.id))
    await catat_audit(db, None, "NONAKTIF_OTOMATIS", "users", user.id, {"username": user.username, "batas_hari": hari})


async def nonaktifkan_tidak_aktif(db: AsyncSession) -> list[str]:
    """Tugas harian: nonaktifkan semua akun non-ADMIN yang melewati batas. Tidak commit."""
    hari, batas = await batas_waktu(db)
    akun = (await db.execute(
        select(User).join(Role, Role.id == User.role_id)
        .where(User.aktif.is_(True), Role.kode != "ADMIN", User.username != USERNAME_SISTEM, terakhir_aktif() < batas)
        .order_by(User.username))).scalars().all()
    for u in akun:
        await nonaktifkan(db, u, hari)
    return [u.username for u in akun]
