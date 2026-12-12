"""dokumen hasil dengan kode verifikasi (temuan audit T7)

Revision ID: 0004
Revises: 0003
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "dokumen_hasil",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("order_id", sa.BigInteger(), sa.ForeignKey("lab_order.id", ondelete="CASCADE",
                                                              name="fk_dokumen_hasil_order_id_lab_order"), nullable=False),
        sa.Column("kode", sa.String(40), nullable=False),
        sa.Column("hash_isi", sa.String(64), nullable=False),
        sa.Column("isi", postgresql.JSONB(), nullable=False),
        sa.Column("dibuat_oleh", sa.Integer(), sa.ForeignKey("users.id", name="fk_dokumen_hasil_dibuat_oleh_users"), nullable=False),
        sa.Column("dibuat_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.UniqueConstraint("kode", name="uq_dokumen_hasil_kode"),
        sa.UniqueConstraint("order_id", "hash_isi", name="uq_dokumen_isi"),
    )
    op.create_index("ix_dokumen_hasil_order_id", "dokumen_hasil", ["order_id"])


def downgrade() -> None:
    op.drop_table("dokumen_hasil")
