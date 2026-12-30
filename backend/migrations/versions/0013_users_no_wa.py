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


def downgrade() -> None:
    op.drop_index("uq_users_no_wa", table_name="users")
    op.drop_column("users", "no_wa")
