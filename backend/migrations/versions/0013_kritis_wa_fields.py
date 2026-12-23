"""tambah field WA untuk konfirmasi nilai kritis: wa_phone, wa_status, wa_message_id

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
    op.add_column("nilai_kritis_lapor", sa.Column("wa_phone", sa.String(30), nullable=True, comment="Nomor WA dokter penerima"))
    op.add_column("nilai_kritis_lapor", sa.Column("wa_status", sa.String(20), nullable=True, server_default="TERKIRIM", comment="Status konfirmasi WA: TERKIRIM, DIKIRMIMAN, SETUJU, ULANG"))
    op.add_column("nilai_kritis_lapor", sa.Column("wa_message_id", sa.String(100), nullable=True, comment="ID pesan WA untuk tracking reply"))
    op.create_index("idx_nilai_kritis_lapor_wa_phone", "nilai_kritis_lapor", ["wa_phone"])


def downgrade() -> None:
    op.drop_index("nilai_kritis_lapor_wa_phone", table_name="nilai_kritis_lapor")
    op.drop_column("nilai_kritis_lapor", "wa_message_id")
    op.drop_column("nilai_kritis_lapor", "wa_status")
    op.drop_column("nilai_kritis_lapor", "wa_phone")