"""hapus verifikasi dua langkah (MFA/TOTP) atas permintaan pengguna

Revision ID: 0008
Revises: 0007
"""
from alembic import op
import sqlalchemy as sa

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("DELETE FROM pengaturan WHERE kunci = 'wajib_mfa'")
    for c in ("totp_langkah_terakhir", "totp_aktif", "totp_rahasia"):
        op.drop_column("users", c)


def downgrade() -> None:
    op.add_column("users", sa.Column("totp_rahasia", sa.String(200), nullable=True))
    op.add_column("users", sa.Column("totp_aktif", sa.Boolean(), server_default="false", nullable=False))
    op.add_column("users", sa.Column("totp_langkah_terakhir", sa.BigInteger(), nullable=True))
