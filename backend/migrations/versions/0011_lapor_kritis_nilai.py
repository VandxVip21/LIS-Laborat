"""laporan nilai kritis menyimpan nilai yang dilaporkan, supaya nilai yang berubah wajib dilapor ulang

Revision ID: 0011
Revises: 0010
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0011'
down_revision: Union[str, Sequence[str], None] = '0010'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("nilai_kritis_lapor", sa.Column("nilai", sa.String(100), nullable=True))
    # Laporan lama tidak mencatat nilainya; anggap yang dilaporkan adalah nilai yang tersimpan sekarang,
    # sehingga hasil yang sudah dilapor tidak mendadak dianggap belum dilapor setelah pembaruan.
    op.execute("UPDATE nilai_kritis_lapor l SET nilai = h.nilai FROM hasil h WHERE h.id = l.hasil_id")


def downgrade() -> None:
    op.drop_column("nilai_kritis_lapor", "nilai")
