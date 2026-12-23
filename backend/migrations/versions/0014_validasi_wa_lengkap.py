"""Tabel validasi WA, link dokter, log WA, catatan dokter, akses, jadwal jaga."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Add wa_phone to users for DOKTER_PK mapping
    op.add_column("users", sa.Column("wa_phone", sa.String(30), nullable=True))
    op.create_index("idx_users_wa_phone", "users", ["wa_phone"])

    # 2. Jadwal jaga dokter PK
    op.create_table(
        "jadwal_jaga",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("tanggal", sa.Date, nullable=False),
        sa.Column("mulai_jam", sa.Time, nullable=True),
        sa.Column("selesai_jam", sa.Time, nullable=True),
        sa.Column("posisi", sa.String(10), nullable=False),  # JAGA / CADANGAN
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("aktif", sa.Boolean, default=True, server_default="true"),
    )
    op.create_index("idx_jadwal_tanggal_posisi", "jadwal_jaga", ["tanggal", "posisi"])
    op.create_index("idx_jadwal_user_tanggal", "jadwal_jaga", ["user_id", "tanggal"])

    # 3. Validasi permintaan (1 per lapor-kritis via WA)
    op.create_table(
        "validasi_permintaan",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("order_id", sa.BigInteger, sa.ForeignKey("lab_order.id", ondelete="CASCADE"), nullable=False),
        sa.Column("hasil_ids", JSONB, nullable=False),  # list of int
        sa.Column("reply_code", sa.String(8), unique=True, nullable=False),
        sa.Column("link_token", sa.String(64), unique=True, nullable=False),
        sa.Column("link_status", sa.String(20), nullable=False, server_default="active"),  # active/expired/used/revoked
        sa.Column("link_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("otp_required", sa.Boolean, default=False, server_default="false"),
        sa.Column("otp_hash", sa.String(64), nullable=True),
        sa.Column("otp_attempts", sa.Integer, default=0, server_default="0"),
        sa.Column("otp_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_last_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("priority", sa.String(10), nullable=False, server_default="normal"),  # critical/normal
        sa.Column("wa_status", sa.String(30), nullable=False, server_default="queued"),
        sa.Column("waktu_kirim", sa.DateTime(timezone=True), nullable=True),
        sa.Column("doctor_user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True),
        sa.Column("doctor_wa", sa.String(30), nullable=True),
        sa.Column("backup_user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True),
        sa.Column("backup_wa", sa.String(30), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),  # pending/approved/rerun_requested
        sa.Column("decision_by_user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True),
        sa.Column("decision_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("escalation_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("escalation_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("escalation_stopped_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("wa_message_id", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )
    op.create_index("idx_validasi_order", "validasi_permintaan", ["order_id"])
    op.create_index("idx_validasi_link_token", "validasi_permintaan", ["link_token"])
    op.create_index("idx_validasi_reply_code", "validasi_permintaan", ["reply_code"])
    op.create_index("idx_validasi_wa_status", "validasi_permintaan", ["wa_status"])
    op.create_index("idx_validasi_escalation", "validasi_permintaan", ["escalation_due_at"])

    # 4. WA log
    op.create_table(
        "validasi_wa_log",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("permintaan_id", sa.BigInteger, sa.ForeignKey("validasi_permintaan.id", ondelete="CASCADE"), nullable=False),
        sa.Column("direction", sa.String(3), nullable=False),  # out / in
        sa.Column("at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("doctor_name", sa.String(100), nullable=True),
        sa.Column("masked_phone", sa.String(20), nullable=True),
        sa.Column("status", sa.String(30), nullable=True),
        sa.Column("resent_by", sa.String(100), nullable=True),
        sa.Column("error", sa.Text, nullable=True),
        sa.Column("raw_text", sa.Text, nullable=True),
        sa.Column("parsed_command", sa.String(20), nullable=True),
        sa.Column("from_masked", sa.String(20), nullable=True),
        sa.Column("matched", sa.Boolean, default=False, server_default="false"),
        sa.Column("reason", sa.Text, nullable=True),
        sa.Column("wa_message_id", sa.String(64), nullable=True),
        sa.Column("phone_full", sa.String(30), nullable=True),  # server only
    )
    op.create_index("idx_wa_log_permintaan_at", "validasi_wa_log", ["permintaan_id", "at"])

    # 5. Catatan dokter (from WA note command)
    op.create_table(
        "validasi_catatan",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("permintaan_id", sa.BigInteger, sa.ForeignKey("validasi_permintaan.id", ondelete="CASCADE"), nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("by_name", sa.String(100), nullable=False),
        sa.Column("by_user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True),
        sa.Column("at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("source", sa.String(10), nullable=False, server_default="whatsapp"),  # whatsapp / app
    )
    op.create_index("idx_catatan_permintaan_at", "validasi_catatan", ["permintaan_id", "at"])

    # 6. Akses token (Bearer untuk dokter)
    op.create_table(
        "validasi_akses",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("token_hash", sa.String(64), unique=True, nullable=False),
        sa.Column("permintaan_id", sa.BigInteger, sa.ForeignKey("validasi_permintaan.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("ip", sa.String(45), nullable=True),
        sa.Column("user_agent", sa.String(255), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("idx_akses_token", "validasi_akses", ["token_hash"])
    op.create_index("idx_akses_permintaan", "validasi_akses", ["permintaan_id"])

    # 7. New columns on nilai_kritis_lapor for report actions
    op.add_column("nilai_kritis_lapor", sa.Column("actions", JSONB, nullable=True))
    op.add_column("nilai_kritis_lapor", sa.Column("receiver_role", sa.String(50), nullable=True))
    op.add_column("nilai_kritis_lapor", sa.Column("note", sa.Text, nullable=True))
    # handled_at for "Tangani" button - use separate table for new fields
    op.add_column("nilai_kritis_lapor", sa.Column("handled_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("nilai_kritis_lapor", sa.Column("handled_by_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True))
    op.add_column("nilai_kritis_lapor", sa.Column("escalation_acknowledged_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("nilai_kritis_lapor", sa.Column("escalation_acknowledged_by_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True))
    op.add_column("nilai_kritis_lapor", sa.Column("escalation_acknowledged_due_at", sa.DateTime(timezone=True), nullable=True))

    # 8. Add wa_nomor_lis to pengaturan for WA reply number
    op.execute("INSERT INTO pengaturan (kunci, nilai) VALUES ('wa_nomor_lis', '6281100000000') ON CONFLICT (kunci) DO NOTHING")
    op.execute("INSERT INTO pengaturan (kunci, nilai) VALUES ('wa_validasi_host', 'http://localhost:5173') ON CONFLICT (kunci) DO NOTHING")


def downgrade() -> None:
    op.drop_table("validasi_akses")
    op.drop_table("validasi_catatan")
    op.drop_table("validasi_wa_log")
    op.drop_table("validasi_permintaan")
    op.drop_table("jadwal_jaga")
    op.drop_column("users", "wa_phone")
    for col in ["actions", "receiver_role", "note", "handled_at", "handled_by_id",
                "escalation_acknowledged_at", "escalation_acknowledged_by_id", "escalation_acknowledged_due_at"]:
        op.drop_column("nilai_kritis_lapor", col)
    op.execute("DELETE FROM pengaturan WHERE kunci IN ('wa_nomor_lis', 'wa_validasi_host')")

