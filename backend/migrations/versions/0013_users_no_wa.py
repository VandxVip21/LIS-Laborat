"""nomor HP WhatsApp akun Dokter PK: users.no_wa, unik antar akun

Format tersimpan 62xxxxxxxxxx (angka saja, 10–15 digit), dinormalkan di aplikasi (lis/core/telepon.py).
NULL = akun tidak bisa dikirimi WhatsApp. Indeks unik parsial uq_users_no_wa: satu nomor hanya untuk satu
akun, NULL boleh berulang. Rollback: `alembic downgrade 0012` menghapus indeks lalu kolom beserta isinya.

Revision ID: 0013
Revises: 0012
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0013'
down_revision: Union[str, Sequence[str], None] = '0012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("no_wa", sa.String(20), nullable=True))
    op.create_index("uq_users_no_wa", "users", ["no_wa"], unique=True,
                    postgresql_where=sa.text("no_wa IS NOT NULL"))
    # Konfirmasi dokter atas nilai kritis lewat WhatsApp (gateway MultiWA).
    op.add_column("nilai_kritis_lapor", sa.Column("wa_phone", sa.String(30), nullable=True,
                    comment="Nomor WA dokter penerima"))
    op.add_column("nilai_kritis_lapor", sa.Column("wa_status", sa.String(20), nullable=True,
                    comment="Status konfirmasi WA: TERKIRIM, SETUJU, ULANG, CATATAN, GAGAL"))
    op.add_column("nilai_kritis_lapor", sa.Column("wa_message_id", sa.String(100), nullable=True,
                    comment="ID pesan MultiWA untuk pelacakan balasan"))
    op.create_index("idx_nilai_kritis_lapor_wa_phone", "nilai_kritis_lapor", ["wa_phone"])


def downgrade() -> None:
    op.drop_index("idx_nilai_kritis_lapor_wa_phone", table_name="nilai_kritis_lapor")
    op.drop_column("nilai_kritis_lapor", "wa_message_id")
    op.drop_column("nilai_kritis_lapor", "wa_status")
    op.drop_column("nilai_kritis_lapor", "wa_phone")
    op.drop_index("uq_users_no_wa", table_name="users")
    op.drop_column("users", "no_wa")
