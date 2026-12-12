"""pemberitahuan revisi hasil (temuan audit T8)

Revision ID: 0005
Revises: 0004
"""
from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "pemberitahuan_revisi",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("order_id", sa.BigInteger(), sa.ForeignKey("lab_order.id", ondelete="CASCADE", name="fk_pemberitahuan_revisi_order_id_lab_order"), nullable=False),
        sa.Column("hasil_id", sa.BigInteger(), sa.ForeignKey("hasil.id", ondelete="CASCADE", name="fk_pemberitahuan_revisi_hasil_id_hasil"), nullable=False),
        sa.Column("nilai_lama", sa.String(100)),
        sa.Column("nilai_baru", sa.String(100)),
        sa.Column("alasan", sa.String(255), nullable=False),
        sa.Column("dikoreksi_oleh", sa.Integer(), sa.ForeignKey("users.id", name="fk_pemberitahuan_revisi_dikoreksi_oleh_users"), nullable=False),
        sa.Column("dikoreksi_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("disampaikan_ke", sa.String(100)),
        sa.Column("via", sa.String(12)),
        sa.Column("keterangan", sa.String(255)),
        sa.Column("petugas_id", sa.Integer(), sa.ForeignKey("users.id", name="fk_pemberitahuan_revisi_petugas_id_users")),
        sa.Column("disampaikan_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("via IN ('TELEPON', 'WA', 'LANGSUNG', 'SISTEM', 'CETAK_ULANG')", name="ck_pemberitahuan_revisi_via"),
    )
    op.create_index("ix_pemberitahuan_revisi_order_id", "pemberitahuan_revisi", ["order_id"])
    op.create_index("ix_pemberitahuan_revisi_disampaikan_at", "pemberitahuan_revisi", ["disampaikan_at"])


def downgrade() -> None:
    op.drop_table("pemberitahuan_revisi")
