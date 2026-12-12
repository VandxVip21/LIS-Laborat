from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, MetaData, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

KONVENSI = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=KONVENSI)


def pilihan(kolom: str, nilai: tuple[str, ...], nama: str | None = None) -> CheckConstraint:
    """Pengganti ENUM MySQL: VARCHAR + CHECK."""
    daftar = ", ".join(f"'{v}'" for v in nilai)
    return CheckConstraint(f"{kolom} IN ({daftar})", name=nama or kolom)


def waktu_sekarang(**kw) -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False, **kw)
