"""temuan audit prioritas sedang dan rendah: status bayar, IP alat, stabilitas sampel, gabung pasien, dan lainnya

Revision ID: 0012
Revises: 0011
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0012'
down_revision: Union[str, Sequence[str], None] = '0011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Status bayar order (kasir hanya mencetak hasil order yang lunas)
    op.add_column("lab_order", sa.Column("lunas_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("lab_order", sa.Column("lunas_oleh", sa.Integer, sa.ForeignKey("users.id"), nullable=True))
    # IP yang boleh menyambung ke port alat
    op.add_column("alat", sa.Column("ip_diizinkan", sa.String(255), nullable=True))
    # Gabung pasien ganda
    op.add_column("pasien", sa.Column("digabung_ke", sa.Integer, sa.ForeignKey("pasien.id"), nullable=True))
    # Patokan penonaktifan otomatis akun yang diaktifkan lagi oleh admin
    op.add_column("users", sa.Column("aktif_sejak", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "aktif_sejak")
    op.drop_column("pasien", "digabung_ke")
    op.drop_column("alat", "ip_diizinkan")
    op.drop_column("lab_order", "lunas_oleh")
    op.drop_column("lab_order", "lunas_at")
