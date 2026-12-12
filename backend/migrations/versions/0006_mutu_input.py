"""batas mustahil dan delta check per pemeriksaan (temuan audit T11)

Revision ID: 0006
Revises: 0005
"""
from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

MUTU = {
    "HGB": ("1", "25", "20"), "WBC": ("0", "500", "50"), "HCT": ("5", "80", "20"),
    "PLT": ("0", "5000", "50"), "GDS": ("5", "2000", None),
}


def upgrade() -> None:
    op.add_column("lab_test", sa.Column("batas_mustahil_min", sa.Numeric(12, 4)))
    op.add_column("lab_test", sa.Column("batas_mustahil_max", sa.Numeric(12, 4)))
    op.add_column("lab_test", sa.Column("delta_persen", sa.Numeric(6, 2)))
    op.add_column("lab_test", sa.Column("delta_hari", sa.SmallInteger(), server_default="7", nullable=False))
    t = sa.table("lab_test", sa.column("kode"), sa.column("batas_mustahil_min"), sa.column("batas_mustahil_max"),
                 sa.column("delta_persen"))
    for kode, (lo, hi, dp) in MUTU.items():
        op.execute(t.update().where(t.c.kode == kode).values(batas_mustahil_min=lo, batas_mustahil_max=hi, delta_persen=dp))


def downgrade() -> None:
    for c in ("delta_hari", "delta_persen", "batas_mustahil_max", "batas_mustahil_min"):
        op.drop_column("lab_test", c)
