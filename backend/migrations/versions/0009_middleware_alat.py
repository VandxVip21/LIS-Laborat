"""middleware alat: profil, status koneksi, tindak lanjut pesan alat

Revision ID: 0009
Revises: 0008
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Path folder hasil dan path serial (/dev/serial/by-id/...) bisa jauh lebih panjang dari 60/20 karakter.
    op.alter_column("alat", "host", type_=sa.String(255))
    op.alter_column("alat", "port", type_=sa.String(120))
    op.add_column("alat", sa.Column("profil", sa.String(30)))
    op.add_column("alat", sa.Column("status_koneksi", sa.String(12)))
    op.add_column("alat", sa.Column("status_ket", sa.String(255)))
    op.add_column("alat", sa.Column("status_waktu", sa.DateTime(timezone=True)))
    op.add_column("instrument_message", sa.Column("rincian", JSONB))
    op.add_column("instrument_message", sa.Column("perlu_tindakan", sa.Boolean(), nullable=False,
                                                  server_default="false"))
    op.add_column("instrument_message", sa.Column("ditangani_oleh", sa.Integer(),
                                                  sa.ForeignKey("users.id", name="fk_msg_ditangani_users")))
    op.add_column("instrument_message", sa.Column("ditangani_at", sa.DateTime(timezone=True)))
    op.add_column("instrument_message", sa.Column("catatan_tindakan", sa.String(255)))
    op.create_index("idx_msg_tindakan", "instrument_message", ["waktu"],
                    postgresql_where=sa.text("perlu_tindakan AND ditangani_at IS NULL"))


def downgrade() -> None:
    op.drop_index("idx_msg_tindakan", "instrument_message")
    for c in ("catatan_tindakan", "ditangani_at", "ditangani_oleh", "perlu_tindakan", "rincian"):
        op.drop_column("instrument_message", c)
    for c in ("status_waktu", "status_ket", "status_koneksi", "profil"):
        op.drop_column("alat", c)
    op.alter_column("alat", "port", type_=sa.String(20))
    op.alter_column("alat", "host", type_=sa.String(60))
