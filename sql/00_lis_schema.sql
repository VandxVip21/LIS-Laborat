-- =====================================================================
-- LIS (Laboratory Information System) - Skema Database
-- Target  : MySQL 8 / MariaDB 10.6+ (sejalan dengan SIMRS Khanza)
-- Catatan : Pasien/dokter/unit bisa di-sync dari SIMRS via bridging.
-- =====================================================================

SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS lis DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE lis;

-- ---------------------------------------------------------------------
-- 1. USER & AKSES
-- ---------------------------------------------------------------------
CREATE TABLE roles (
  id            TINYINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  kode          VARCHAR(30) NOT NULL UNIQUE,        -- ADMIN, ANALIS, DOKTER_PK, SAMPLING, KASIR
  nama          VARCHAR(60) NOT NULL
);

CREATE TABLE users (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  username      VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  nama          VARCHAR(100) NOT NULL,
  role_id       TINYINT UNSIGNED NOT NULL,
  no_sip        VARCHAR(50) NULL,                    -- untuk analis/dokter PK (tanda tangan hasil)
  ttd_path      VARCHAR(255) NULL,                   -- gambar tanda tangan / QR TTE
  aktif         TINYINT(1) NOT NULL DEFAULT 1,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id)
);

-- ---------------------------------------------------------------------
-- 2. MASTER PASIEN & PENGIRIM (sync dari SIMRS)
-- ---------------------------------------------------------------------
CREATE TABLE pasien (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  no_rm         VARCHAR(15) NOT NULL UNIQUE,
  nik           CHAR(16) NULL,
  ihs_number    VARCHAR(20) NULL,                    -- ID SATUSEHAT
  nama          VARCHAR(100) NOT NULL,
  jk            ENUM('L','P') NOT NULL,
  tgl_lahir     DATE NOT NULL,
  alamat        VARCHAR(255) NULL,
  no_hp         VARCHAR(20) NULL,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_pasien_nama (nama),
  INDEX idx_pasien_nik (nik)
);

CREATE TABLE dokter (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  kode          VARCHAR(20) NOT NULL UNIQUE,         -- = kd_dokter di Khanza
  nama          VARCHAR(100) NOT NULL,
  spesialis     VARCHAR(60) NULL,
  ihs_practitioner VARCHAR(20) NULL,
  aktif         TINYINT(1) NOT NULL DEFAULT 1
);

CREATE TABLE unit (
  id            SMALLINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  kode          VARCHAR(20) NOT NULL UNIQUE,         -- = kd_poli / kd_bangsal
  nama          VARCHAR(100) NOT NULL,
  tipe          ENUM('RAJAL','RANAP','IGD','MCU','LUAR') NOT NULL
);

CREATE TABLE penjamin (
  id            SMALLINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  kode          VARCHAR(20) NOT NULL UNIQUE,         -- = kd_pj di Khanza
  nama          VARCHAR(100) NOT NULL                -- UMUM, BPJS, ASURANSI X
);

-- ---------------------------------------------------------------------
-- 3. MASTER PEMERIKSAAN
-- ---------------------------------------------------------------------
CREATE TABLE lab_kategori (
  id            SMALLINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nama          VARCHAR(60) NOT NULL,                -- Hematologi, Kimia Klinik, Imunoserologi, Urinalisa, Mikrobiologi
  urutan        SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE spesimen_tipe (
  id            SMALLINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  kode          VARCHAR(20) NOT NULL UNIQUE,         -- EDTA, SERUM, CITRATE, URINE, FECES, SWAB
  nama          VARCHAR(60) NOT NULL,
  warna_tabung  VARCHAR(20) NULL,                    -- ungu, merah/kuning, biru, -
  volume_ml     DECIMAL(5,2) NULL,
  stabilitas_jam SMALLINT NULL
);

CREATE TABLE lab_test (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  kode          VARCHAR(20) NOT NULL UNIQUE,
  nama          VARCHAR(100) NOT NULL,
  kategori_id   SMALLINT UNSIGNED NOT NULL,
  spesimen_tipe_id SMALLINT UNSIGNED NULL,
  is_panel      TINYINT(1) NOT NULL DEFAULT 0,       -- 1 = paket (mis. Darah Lengkap)
  is_orderable  TINYINT(1) NOT NULL DEFAULT 1,       -- 0 = hanya parameter dalam panel
  tipe_hasil    ENUM('NUMERIK','TEKS','PILIHAN','HITUNG') NOT NULL DEFAULT 'NUMERIK',
  rumus         VARCHAR(255) NULL,                   -- untuk HITUNG, mis. LDL Friedewald
  pilihan_hasil VARCHAR(255) NULL,                   -- 'Negatif|Positif|+1|+2|+3'
  satuan        VARCHAR(30) NULL,
  desimal       TINYINT NOT NULL DEFAULT 1,
  metode        VARCHAR(60) NULL,
  loinc_code    VARCHAR(20) NULL,                    -- wajib untuk kirim Observation ke SATUSEHAT
  tat_menit     SMALLINT NULL,                       -- target turnaround time
  tarif         DECIMAL(12,2) NOT NULL DEFAULT 0,
  urutan_cetak  SMALLINT NOT NULL DEFAULT 0,
  aktif         TINYINT(1) NOT NULL DEFAULT 1,
  FOREIGN KEY (kategori_id) REFERENCES lab_kategori(id),
  FOREIGN KEY (spesimen_tipe_id) REFERENCES spesimen_tipe(id)
);

CREATE TABLE lab_test_panel (
  panel_id      INT UNSIGNED NOT NULL,
  test_id       INT UNSIGNED NOT NULL,
  urutan        SMALLINT NOT NULL DEFAULT 0,
  PRIMARY KEY (panel_id, test_id),
  FOREIGN KEY (panel_id) REFERENCES lab_test(id),
  FOREIGN KEY (test_id) REFERENCES lab_test(id)
);

CREATE TABLE nilai_rujukan (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  test_id       INT UNSIGNED NOT NULL,
  jk            ENUM('L','P','S') NOT NULL DEFAULT 'S',   -- S = semua
  umur_min_hari INT NOT NULL DEFAULT 0,
  umur_max_hari INT NOT NULL DEFAULT 54750,               -- 150 th
  nilai_min     DECIMAL(12,4) NULL,
  nilai_max     DECIMAL(12,4) NULL,
  kritis_min    DECIMAL(12,4) NULL,
  kritis_max    DECIMAL(12,4) NULL,
  teks_rujukan  VARCHAR(100) NULL,                        -- tampil di cetakan, mis. '13.0 - 17.0'
  FOREIGN KEY (test_id) REFERENCES lab_test(id),
  INDEX idx_rujukan_lookup (test_id, jk, umur_min_hari, umur_max_hari)
);

-- ---------------------------------------------------------------------
-- 4. ALAT / ANALYZER (interfacing ASTM / HL7)
-- ---------------------------------------------------------------------
CREATE TABLE alat (
  id            SMALLINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nama          VARCHAR(100) NOT NULL,               -- mis. Sysmex XN-350, Mindray BS-240
  merk          VARCHAR(60) NULL,
  protokol      ENUM('ASTM','HL7','LIS2-A2','FILE','LAINNYA') NOT NULL,
  koneksi       ENUM('SERIAL','TCP_SERVER','TCP_CLIENT','FOLDER') NOT NULL,
  host          VARCHAR(60) NULL,
  port          VARCHAR(20) NULL,                    -- 5100 / COM3
  bidirectional TINYINT(1) NOT NULL DEFAULT 0,       -- host query / kirim worklist
  aktif         TINYINT(1) NOT NULL DEFAULT 1
);

CREATE TABLE alat_test_map (
  alat_id       SMALLINT UNSIGNED NOT NULL,
  kode_alat     VARCHAR(30) NOT NULL,                -- kode parameter di alat, mis. 'WBC', 'HGB'
  test_id       INT UNSIGNED NOT NULL,
  faktor        DECIMAL(10,4) NOT NULL DEFAULT 1,    -- konversi satuan bila perlu
  PRIMARY KEY (alat_id, kode_alat),
  FOREIGN KEY (alat_id) REFERENCES alat(id),
  FOREIGN KEY (test_id) REFERENCES lab_test(id)
);

-- ---------------------------------------------------------------------
-- 5. TRANSAKSI: ORDER
-- ---------------------------------------------------------------------
CREATE TABLE lab_order (
  id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  no_order        VARCHAR(20) NOT NULL UNIQUE,       -- dari SIMRS (noorder permintaan_lab)
  no_lab          VARCHAR(20) NOT NULL UNIQUE,       -- nomor internal lab, mis. 2612110001
  pasien_id       INT UNSIGNED NOT NULL,
  no_rawat        VARCHAR(20) NULL,                  -- referensi kunjungan SIMRS
  dokter_pengirim_id INT UNSIGNED NULL,
  unit_id         SMALLINT UNSIGNED NULL,
  penjamin_id     SMALLINT UNSIGNED NULL,
  diagnosa_klinis VARCHAR(255) NULL,
  prioritas       ENUM('RUTIN','CITO') NOT NULL DEFAULT 'RUTIN',
  status          ENUM('ORDER','SAMPLING','DITERIMA','PROSES','VERIFIKASI','VALIDASI','SELESAI','BATAL')
                  NOT NULL DEFAULT 'ORDER',
  sumber          ENUM('SIMRS','MANUAL','MCU','RUJUKAN_LUAR') NOT NULL DEFAULT 'SIMRS',
  tgl_order       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  tgl_selesai     DATETIME NULL,
  catatan         TEXT NULL,
  created_by      INT UNSIGNED NULL,
  FOREIGN KEY (pasien_id) REFERENCES pasien(id),
  FOREIGN KEY (dokter_pengirim_id) REFERENCES dokter(id),
  FOREIGN KEY (unit_id) REFERENCES unit(id),
  FOREIGN KEY (penjamin_id) REFERENCES penjamin(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_order_status_tgl (status, tgl_order),
  INDEX idx_order_rawat (no_rawat)
);

CREATE TABLE lab_order_item (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  order_id      BIGINT UNSIGNED NOT NULL,
  test_id       INT UNSIGNED NOT NULL,               -- yang dipesan (bisa panel)
  harga         DECIMAL(12,2) NOT NULL DEFAULT 0,
  status        ENUM('AKTIF','BATAL') NOT NULL DEFAULT 'AKTIF',
  FOREIGN KEY (order_id) REFERENCES lab_order(id) ON DELETE CASCADE,
  FOREIGN KEY (test_id) REFERENCES lab_test(id)
);

-- ---------------------------------------------------------------------
-- 6. TRANSAKSI: SPESIMEN (barcode per tabung)
-- ---------------------------------------------------------------------
CREATE TABLE spesimen (
  id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  order_id        BIGINT UNSIGNED NOT NULL,
  spesimen_tipe_id SMALLINT UNSIGNED NOT NULL,
  barcode         VARCHAR(30) NOT NULL UNIQUE,       -- no_lab + kode tabung, mis. 2612110001-01
  waktu_ambil     DATETIME NULL,
  petugas_ambil   INT UNSIGNED NULL,
  waktu_terima    DATETIME NULL,
  petugas_terima  INT UNSIGNED NULL,
  status          ENUM('MENUNGGU','DIAMBIL','DITERIMA','DITOLAK') NOT NULL DEFAULT 'MENUNGGU',
  alasan_tolak    VARCHAR(100) NULL,                 -- hemolisis, lipemik, volume kurang, label salah
  FOREIGN KEY (order_id) REFERENCES lab_order(id) ON DELETE CASCADE,
  FOREIGN KEY (spesimen_tipe_id) REFERENCES spesimen_tipe(id),
  FOREIGN KEY (petugas_ambil) REFERENCES users(id),
  FOREIGN KEY (petugas_terima) REFERENCES users(id)
);

-- ---------------------------------------------------------------------
-- 7. TRANSAKSI: HASIL
-- ---------------------------------------------------------------------
CREATE TABLE hasil (
  id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  order_id        BIGINT UNSIGNED NOT NULL,
  order_item_id   BIGINT UNSIGNED NOT NULL,          -- item yang dipesan (panel induk)
  test_id         INT UNSIGNED NOT NULL,             -- parameter aktual
  spesimen_id     BIGINT UNSIGNED NULL,
  nilai           VARCHAR(100) NULL,                 -- tampilan (teks / angka)
  nilai_numerik   DECIMAL(14,4) NULL,                -- untuk flagging, delta check, grafik
  satuan          VARCHAR(30) NULL,                  -- snapshot saat hasil keluar
  rujukan_teks    VARCHAR(100) NULL,                 -- snapshot nilai rujukan
  flag            ENUM('N','L','H','LL','HH','A') NULL,  -- LL/HH = kritis, A = abnormal teks
  sumber          ENUM('ALAT','MANUAL','HITUNG') NOT NULL DEFAULT 'MANUAL',
  alat_id         SMALLINT UNSIGNED NULL,
  status          ENUM('KOSONG','DRAFT','VERIFIKASI','VALIDASI') NOT NULL DEFAULT 'KOSONG',
  input_by        INT UNSIGNED NULL,
  input_at        DATETIME NULL,
  verified_by     INT UNSIGNED NULL,                 -- analis (validasi teknis)
  verified_at     DATETIME NULL,
  validated_by    INT UNSIGNED NULL,                 -- dokter Sp.PK (validasi medis)
  validated_at    DATETIME NULL,
  catatan         VARCHAR(255) NULL,
  FOREIGN KEY (order_id) REFERENCES lab_order(id) ON DELETE CASCADE,
  FOREIGN KEY (order_item_id) REFERENCES lab_order_item(id) ON DELETE CASCADE,
  FOREIGN KEY (test_id) REFERENCES lab_test(id),
  FOREIGN KEY (spesimen_id) REFERENCES spesimen(id),
  FOREIGN KEY (alat_id) REFERENCES alat(id),
  FOREIGN KEY (input_by) REFERENCES users(id),
  FOREIGN KEY (verified_by) REFERENCES users(id),
  FOREIGN KEY (validated_by) REFERENCES users(id),
  UNIQUE KEY uq_hasil (order_id, test_id),
  INDEX idx_hasil_status (status)
);

-- Audit trail: setiap perubahan nilai setelah diinput (wajib untuk akreditasi)
CREATE TABLE hasil_riwayat (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  hasil_id      BIGINT UNSIGNED NOT NULL,
  nilai_lama    VARCHAR(100) NULL,
  nilai_baru    VARCHAR(100) NULL,
  status_lama   VARCHAR(20) NULL,
  status_baru   VARCHAR(20) NULL,
  alasan        VARCHAR(255) NULL,
  user_id       INT UNSIGNED NOT NULL,
  waktu         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (hasil_id) REFERENCES hasil(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Pelaporan nilai kritis (SKP / standar akreditasi)
CREATE TABLE nilai_kritis_lapor (
  id              BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  hasil_id        BIGINT UNSIGNED NOT NULL,
  dilaporkan_ke   VARCHAR(100) NOT NULL,             -- nama DPJP / perawat ruangan
  via             ENUM('TELEPON','WA','LANGSUNG','SISTEM') NOT NULL,
  read_back       TINYINT(1) NOT NULL DEFAULT 0,     -- konfirmasi baca ulang (TBaK)
  waktu_lapor     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  petugas_id      INT UNSIGNED NOT NULL,
  FOREIGN KEY (hasil_id) REFERENCES hasil(id),
  FOREIGN KEY (petugas_id) REFERENCES users(id)
);

-- ---------------------------------------------------------------------
-- 8. INTERFACING: LOG PESAN MENTAH DARI/KE ALAT
-- ---------------------------------------------------------------------
CREATE TABLE instrument_message (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  alat_id       SMALLINT UNSIGNED NOT NULL,
  arah          ENUM('IN','OUT') NOT NULL,
  barcode       VARCHAR(30) NULL,
  payload       MEDIUMTEXT NOT NULL,                 -- frame ASTM / HL7 mentah
  status_parse  ENUM('BARU','OK','GAGAL','TIDAK_DIKENAL') NOT NULL DEFAULT 'BARU',
  error_msg     VARCHAR(255) NULL,
  waktu         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (alat_id) REFERENCES alat(id),
  INDEX idx_msg_barcode (barcode),
  INDEX idx_msg_status (status_parse, waktu)
);

-- ---------------------------------------------------------------------
-- 9. QUALITY CONTROL (Levey-Jennings / Westgard)
-- ---------------------------------------------------------------------
CREATE TABLE qc_material (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  alat_id       SMALLINT UNSIGNED NOT NULL,
  test_id       INT UNSIGNED NOT NULL,
  nama_kontrol  VARCHAR(60) NOT NULL,
  no_lot        VARCHAR(30) NOT NULL,
  level         ENUM('L1','L2','L3') NOT NULL,
  target_mean   DECIMAL(12,4) NOT NULL,
  target_sd     DECIMAL(12,4) NOT NULL,
  tgl_expired   DATE NULL,
  aktif         TINYINT(1) NOT NULL DEFAULT 1,
  FOREIGN KEY (alat_id) REFERENCES alat(id),
  FOREIGN KEY (test_id) REFERENCES lab_test(id)
);

CREATE TABLE qc_hasil (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  qc_material_id INT UNSIGNED NOT NULL,
  nilai         DECIMAL(12,4) NOT NULL,
  z_score       DECIMAL(6,2) NULL,
  aturan_westgard VARCHAR(30) NULL,                  -- 1-2s, 1-3s, 2-2s, R-4s, 4-1s, 10x
  status        ENUM('DITERIMA','PERINGATAN','DITOLAK') NOT NULL,
  tindakan      VARCHAR(255) NULL,
  user_id       INT UNSIGNED NOT NULL,
  waktu         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (qc_material_id) REFERENCES qc_material(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ---------------------------------------------------------------------
-- 10. INTEGRASI: ANTRIAN KIRIM KE SIMRS & SATUSEHAT
-- ---------------------------------------------------------------------
CREATE TABLE integrasi_outbox (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  order_id      BIGINT UNSIGNED NOT NULL,
  tujuan        ENUM('SIMRS','SATUSEHAT') NOT NULL,
  resource      VARCHAR(40) NOT NULL,                -- ServiceRequest, Specimen, Observation, DiagnosticReport
  payload       JSON NULL,
  response      JSON NULL,
  resource_id   VARCHAR(64) NULL,                    -- ID balikan SATUSEHAT
  status        ENUM('ANTRI','TERKIRIM','GAGAL') NOT NULL DEFAULT 'ANTRI',
  percobaan     TINYINT NOT NULL DEFAULT 0,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES lab_order(id),
  INDEX idx_outbox_status (status, tujuan)
);

-- Audit umum (login, cetak, batal order, dll.)
CREATE TABLE audit_log (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id       INT UNSIGNED NULL,
  aksi          VARCHAR(50) NOT NULL,
  tabel         VARCHAR(50) NULL,
  ref_id        BIGINT UNSIGNED NULL,
  detail        JSON NULL,
  ip_address    VARCHAR(45) NULL,
  waktu         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_ref (tabel, ref_id)
);

-- ---------------------------------------------------------------------
-- DATA AWAL CONTOH
-- ---------------------------------------------------------------------
INSERT INTO roles (kode, nama) VALUES
 ('ADMIN','Administrator'),('SAMPLING','Petugas Sampling'),
 ('ANALIS','Analis / ATLM'),('DOKTER_PK','Dokter Sp.PK'),('KASIR','Kasir');

INSERT INTO lab_kategori (nama, urutan) VALUES
 ('Hematologi',1),('Kimia Klinik',2),('Imunoserologi',3),('Urinalisa',4),('Mikrobiologi',5);

INSERT INTO spesimen_tipe (kode, nama, warna_tabung, volume_ml, stabilitas_jam) VALUES
 ('EDTA','Darah EDTA','Ungu',3,24),
 ('SERUM','Serum','Merah/Kuning',5,48),
 ('CITRATE','Plasma Sitrat','Biru',2.7,4),
 ('URINE','Urine Sewaktu','-',10,2);

-- Panel Darah Lengkap + parameternya
INSERT INTO lab_test (kode,nama,kategori_id,spesimen_tipe_id,is_panel,is_orderable,tipe_hasil,satuan,desimal,loinc_code,tat_menit,tarif,urutan_cetak) VALUES
 ('DL','Darah Lengkap',1,1,1,1,'TEKS',NULL,0,'58410-2',60,85000,1),
 ('HGB','Hemoglobin',1,1,0,0,'NUMERIK','g/dL',1,'718-7',NULL,0,2),
 ('WBC','Leukosit',1,1,0,0,'NUMERIK','10^3/uL',2,'6690-2',NULL,0,3),
 ('HCT','Hematokrit',1,1,0,0,'NUMERIK','%',1,'4544-3',NULL,0,4),
 ('PLT','Trombosit',1,1,0,0,'NUMERIK','10^3/uL',0,'777-3',NULL,0,5),
 ('GDS','Glukosa Sewaktu',2,2,0,1,'NUMERIK','mg/dL',0,'2345-7',60,25000,10);

INSERT INTO lab_test_panel (panel_id, test_id, urutan)
SELECT p.id, t.id, t.urutan_cetak FROM lab_test p JOIN lab_test t
  ON p.kode='DL' AND t.kode IN ('HGB','WBC','HCT','PLT');

INSERT INTO nilai_rujukan (test_id,jk,nilai_min,nilai_max,kritis_min,kritis_max,teks_rujukan)
SELECT id,'L',13.0,17.0,7.0,20.0,'13.0 - 17.0' FROM lab_test WHERE kode='HGB' UNION ALL
SELECT id,'P',12.0,15.0,7.0,20.0,'12.0 - 15.0' FROM lab_test WHERE kode='HGB' UNION ALL
SELECT id,'S',4.0,10.0,2.0,30.0,'4.0 - 10.0'   FROM lab_test WHERE kode='WBC' UNION ALL
SELECT id,'S',150,400,20,1000,'150 - 400'      FROM lab_test WHERE kode='PLT' UNION ALL
SELECT id,'S',70,140,40,450,'70 - 140'         FROM lab_test WHERE kode='GDS';
