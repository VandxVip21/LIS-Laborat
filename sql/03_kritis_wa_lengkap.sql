-- =====================================================================
-- Kritis WA (tabel baru jadwal_jaga, validasi_permintaan,
-- validasi_wa_log, validasi_catatan, validasi_akses) dan
-- kolom baru pada users / nilai_kritis_lapor.
-- Target: PostgreSQL (sesuai docker-compose.dev.yml).
-- Jalankan SETELAH 00_lis_schema.sql + migrasi Alembic 0001-0012.
-- =====================================================================

-- Kolom baru pada users: nomor WA untuk user DOKTER_PK
ALTER TABLE users ADD COLUMN wa_phone VARCHAR(30);
CREATE INDEX idx_users_wa_phone ON users (wa_phone);

-- jadwal_jaga: jadwal jaga/cadangan dokter PK per tanggal
CREATE TABLE jadwal_jaga (
    id        INTEGER PRIMARY KEY,
    tanggal   DATE NOT NULL,
    mulai_jam TIMESTAMP,
    selesai_jam TIMESTAMP,
    posisi    VARCHAR(10) NOT NULL,  -- JAGA / CADANGAN
    user_id   INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    aktif     BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX idx_jadwal_tanggal_posisi ON jadwal_jaga (tanggal, posisi);
CREATE INDEX idx_jadwal_user_tanggal ON jadwal_jaga (user_id, tanggal);

-- validasi_permintaan: satu permintaan validasi per lapor-kritis via WA
CREATE TABLE validasi_permintaan (
    id                BIGINT PRIMARY KEY,
    order_id          BIGINT NOT NULL REFERENCES lab_order (id) ON DELETE CASCADE,
    hasil_ids         JSONB NOT NULL,
    reply_code        VARCHAR(8) UNIQUE NOT NULL,
    link_token        VARCHAR(64) UNIQUE NOT NULL,
    link_status       VARCHAR(20) NOT NULL DEFAULT 'active',  -- active/expired/used/revoked
    link_expires_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    otp_required      BOOLEAN DEFAULT false,
    otp_hash          VARCHAR(64),
    otp_attempts      INTEGER DEFAULT 0,
    otp_expires_at    TIMESTAMP WITH TIME ZONE,
    otp_last_sent_at  TIMESTAMP WITH TIME ZONE,
    priority          VARCHAR(10) NOT NULL DEFAULT 'normal',  -- critical/normal
    wa_status         VARCHAR(30) NOT NULL DEFAULT 'queued',
    waktu_kirim       TIMESTAMP WITH TIME ZONE,
    doctor_user_id    INTEGER REFERENCES users (id),
    doctor_wa        VARCHAR(30),
    backup_user_id    INTEGER REFERENCES users (id),
    backup_wa         VARCHAR(30),
    status            VARCHAR(20) NOT NULL DEFAULT 'pending',  -- pending/approved/rerun_requested
    decision_by_user_id INTEGER REFERENCES users (id),
    decision_at       TIMESTAMP WITH TIME ZONE,
    escalation_due_at TIMESTAMP WITH TIME ZONE,
    escalation_sent_at TIMESTAMP WITH TIME ZONE,
    escalation_stopped_at TIMESTAMP WITH TIME ZONE,
    wa_message_id     VARCHAR(64),
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    updated_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
CREATE INDEX idx_validasi_order ON validasi_permintaan (order_id);
CREATE INDEX idx_validasi_link_token ON validasi_permintaan (link_token);
CREATE INDEX idx_validasi_reply_code ON validasi_permintaan (reply_code);
CREATE INDEX idx_validasi_wa_status ON validasi_permintaan (wa_status);
CREATE INDEX idx_validasi_escalation ON validasi_permintaan (escalation_due_at);

-- validasi_wa_log: log pesan WA keluar dan balasan masuk per permintaan
CREATE TABLE validasi_wa_log (
    id              BIGINT PRIMARY KEY,
    permintaan_id   BIGINT NOT NULL REFERENCES validasi_permintaan (id) ON DELETE CASCADE,
    direction       VARCHAR(3) NOT NULL,  -- out / in
    at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    doctor_name     VARCHAR(100),
    masked_phone    VARCHAR(20),
    status         VARCHAR(30),
    resent_by      VARCHAR(100),
    error          TEXT,
    raw_text       TEXT,
    parsed_command VARCHAR(20),
    from_masked    VARCHAR(20),
    matched        BOOLEAN DEFAULT false,
    reason         TEXT,
    wa_message_id  VARCHAR(64),
    phone_full     VARCHAR(30)  -- server only
);
CREATE INDEX idx_wa_log_permintaan_at ON validasi_wa_log (permintaan_id, at);

-- validasi_catatan: catatan dari doktor (via WA CATATAN)
CREATE TABLE validasi_catatan (
    id              BIGINT PRIMARY KEY,
    permintaan_id   BIGINT NOT NULL REFERENCES validasi_permintaan (id) ON DELETE CASCADE,
    text            TEXT NOT NULL,
    by_name         VARCHAR(100) NOT NULL,
    by_user_id      INTEGER REFERENCES users (id),
    at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    source         VARCHAR(10) NOT NULL DEFAULT 'whatsapp'  -- whatsapp / app
);
CREATE INDEX idx_catatan_permintaan_at ON validasi_catatan (permintaan_id, at);

-- validasi_akses: Bearer token akses dokter ke halaman validasi
CREATE TABLE validasi_akses (
    id            BIGINT PRIMARY KEY,
    token_hash    VARCHAR(64) UNIQUE NOT NULL,
    permintaan_id BIGINT NOT NULL REFERENCES validasi_permintaan (id) ON DELETE CASCADE,
    user_id       INTEGER REFERENCES users (id),
    expires_at    TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    ip            VARCHAR(45),
    user_agent    VARCHAR(255),
    revoked_at    TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_akses_token ON validasi_akses (token_hash);
CREATE INDEX idx_akses_permintaan ON validasi_akses (permintaan_id);

-- Kolom baru pada nilai_kritis_lapor (lapor kritis + aksi terkait workflow WA)
ALTER TABLE nilai_kritis_lapor
    ADD COLUMN wa_phone VARCHAR(30),
    ADD COLUMN wa_status VARCHAR(20) DEFAULT 'TERKIRIM',
    ADD COLUMN wa_message_id VARCHAR(100),
    ADD COLUMN actions JSONB,
    ADD COLUMN receiver_role VARCHAR(50),
    ADD COLUMN note TEXT,
    ADD COLUMN handled_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN handled_by_id INTEGER REFERENCES users (id),
    ADD COLUMN escalation_acknowledged_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN escalation_acknowledged_by_id INTEGER REFERENCES users (id),
    ADD COLUMN escalation_acknowledged_due_at TIMESTAMP WITH TIME ZONE;

-- Pengaturan tambahan untuk WA reply number dan host validasi
INSERT INTO pengaturan (kunci, nilai) VALUES ('wa_nomor_lis', '6281100000000')
ON CONFLICT (kunci) DO NOTHING;
INSERT INTO pengaturan (kunci, nilai) VALUES ('wa_validasi_host', 'http://localhost:5173')
ON CONFLICT (kunci) DO NOTHING;
