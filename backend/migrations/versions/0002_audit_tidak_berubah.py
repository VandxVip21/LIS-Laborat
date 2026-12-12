"""audit_log hanya-tambah dengan rantai hash (temuan audit T3)

Revision ID: 0002
Revises: 0001
"""
from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

FUNGSI_HASH = r"""
CREATE OR REPLACE FUNCTION audit_hash_baris(sebelum text, a audit_log) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(concat_ws('|',
    coalesce(sebelum, ''), a.urutan::text, a.id::text, coalesce(a.user_id::text, ''), a.aksi,
    coalesce(a.tabel, ''), coalesce(a.ref_id::text, ''), coalesce(a.detail::text, ''),
    coalesce(a.ip_address, ''),
    to_char(a.waktu AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')), 'UTF8')), 'hex')
$$;
"""

TRIGGER_RANTAI = r"""
CREATE OR REPLACE FUNCTION audit_log_rantai() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE terakhir audit_log;
BEGIN
  -- Satu penulis rantai pada satu waktu; kunci dilepas saat transaksi selesai.
  PERFORM pg_advisory_xact_lock(7240115);
  SELECT * INTO terakhir FROM audit_log ORDER BY urutan DESC LIMIT 1;
  NEW.urutan := coalesce(terakhir.urutan, 0) + 1;
  NEW.hash_sebelum := terakhir.hash;
  NEW.hash := audit_hash_baris(NEW.hash_sebelum, NEW);
  RETURN NEW;
END $$;
--
CREATE TRIGGER audit_log_rantai BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_rantai();
--
CREATE OR REPLACE FUNCTION audit_log_tolak() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log hanya boleh ditambah: % ditolak', TG_OP;
END $$;
--
CREATE TRIGGER audit_log_tolak_ubah BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_tolak();
--
CREATE TRIGGER audit_log_tolak_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_tolak();
"""


def upgrade() -> None:
    op.add_column("audit_log", sa.Column("urutan", sa.BigInteger(), nullable=True))
    op.add_column("audit_log", sa.Column("hash_sebelum", sa.String(64), nullable=True))
    op.add_column("audit_log", sa.Column("hash", sa.String(64), nullable=True))
    op.execute(FUNGSI_HASH)
    # Baris lama (sebelum migrasi ini) dirantai sekali, urut id.
    op.execute("""
    DO $$
    DECLARE r audit_log; sebelum text; n bigint := 0;
    BEGIN
      FOR r IN SELECT * FROM audit_log ORDER BY id LOOP
        n := n + 1;
        r.urutan := n; r.hash_sebelum := sebelum;
        UPDATE audit_log SET urutan = n, hash_sebelum = sebelum, hash = audit_hash_baris(sebelum, r)
          WHERE id = r.id RETURNING hash INTO sebelum;
      END LOOP;
    END $$;
    """)
    op.alter_column("audit_log", "urutan", nullable=False)
    op.alter_column("audit_log", "hash", nullable=False)
    op.create_unique_constraint("uq_audit_log_urutan", "audit_log", ["urutan"])
    # asyncpg tidak menerima beberapa perintah dalam satu execute.
    for perintah in TRIGGER_RANTAI.split("\n--\n"):
        op.execute(perintah)


def downgrade() -> None:
    op.execute("DROP TRIGGER audit_log_tolak_truncate ON audit_log")
    op.execute("DROP TRIGGER audit_log_tolak_ubah ON audit_log")
    op.execute("DROP TRIGGER audit_log_rantai ON audit_log")
    op.execute("DROP FUNCTION audit_log_tolak(), audit_log_rantai(), audit_hash_baris(text, audit_log)")
    op.drop_constraint("uq_audit_log_urutan", "audit_log")
    for c in ("hash", "hash_sebelum", "urutan"):
        op.drop_column("audit_log", c)
