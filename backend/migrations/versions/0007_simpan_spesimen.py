"""penyimpanan dan pemusnahan spesimen (temuan audit T12)

Revision ID: 0007
Revises: 0006
"""
from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("spesimen", sa.Column("lokasi_simpan", sa.String(60)))
    op.add_column("spesimen", sa.Column("waktu_simpan", sa.DateTime(timezone=True)))
    op.add_column("spesimen", sa.Column("petugas_simpan", sa.Integer(),
                                        sa.ForeignKey("users.id", name="fk_spesimen_petugas_simpan_users")))
    op.add_column("spesimen", sa.Column("waktu_musnah", sa.DateTime(timezone=True)))
    op.add_column("spesimen", sa.Column("petugas_musnah", sa.Integer(),
                                        sa.ForeignKey("users.id", name="fk_spesimen_petugas_musnah_users")))


def downgrade() -> None:
    for c in ("petugas_musnah", "waktu_musnah", "petugas_simpan", "waktu_simpan", "lokasi_simpan"):
        op.drop_column("spesimen", c)
