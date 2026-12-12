from sqlalchemy.ext.asyncio import AsyncSession

from lis.models import AuditLog


async def catat_audit(
    db: AsyncSession,
    user_id: int | None,
    aksi: str,
    tabel: str | None = None,
    ref_id: int | None = None,
    detail: dict | None = None,
    ip: str | None = None,
) -> None:
    """Catat aksi ke audit_log di transaksi pemanggil. detail hanya berisi id/kode,
    bukan nilai hasil atau data pribadi pasien."""
    db.add(AuditLog(user_id=user_id, aksi=aksi, tabel=tabel, ref_id=ref_id, detail=detail, ip_address=ip))
