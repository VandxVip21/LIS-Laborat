"""kebijakan password dan MFA (temuan audit T10)

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("password_diganti_at", sa.DateTime(timezone=True),
                                     server_default=sa.text("now()"), nullable=False))
    op.add_column("users", sa.Column("totp_rahasia", sa.String(200), nullable=True))
    op.add_column("users", sa.Column("totp_aktif", sa.Boolean(), server_default="false", nullable=False))
    op.add_column("users", sa.Column("totp_langkah_terakhir", sa.BigInteger(), nullable=True))
    op.create_table(
        "password_riwayat",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE", name="fk_password_riwayat_user_id_users"),
                  nullable=False, index=True),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("waktu", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("password_riwayat")
    for c in ("totp_langkah_terakhir", "totp_aktif", "totp_rahasia", "password_diganti_at"):
        op.drop_column("users", c)
