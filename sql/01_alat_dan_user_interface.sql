-- Jalankan setelah lis_schema.sql.
-- User sistem untuk service interfacing + contoh dua alat beserta mapping kodenya.
-- Ganti nama alat, IP/port, dan kode parameter sesuai manual interface alat Anda.
USE lis;

-- User sistem (tidak bisa login: hash '!' bukan hash valid)
INSERT IGNORE INTO users (username, password_hash, nama, role_id, aktif)
SELECT 'interface', '!', 'Service Interfacing Alat', id, 1 FROM roles WHERE kode='ADMIN';

-- Alat 1: hematologi ASTM, alat menyambung ke PC LIS di port 5100, dua arah (host query)
INSERT INTO alat (id, nama, merk, protokol, koneksi, host, port, bidirectional, aktif)
VALUES (1, 'Sysmex XN-350', 'Sysmex', 'ASTM', 'TCP_SERVER', NULL, '5100', 1, 1)
ON DUPLICATE KEY UPDATE nama=VALUES(nama);

-- Alat 2: kimia klinik HL7, alat menyambung ke PC LIS di port 5200, satu arah
INSERT INTO alat (id, nama, merk, protokol, koneksi, host, port, bidirectional, aktif)
VALUES (2, 'Mindray BS-240', 'Mindray', 'HL7', 'TCP_SERVER', NULL, '5200', 0, 1)
ON DUPLICATE KEY UPDATE nama=VALUES(nama);

-- Contoh alat lewat serial (nonaktif): port "COM3@9600" atau "/dev/ttyUSB0@9600"
INSERT INTO alat (id, nama, merk, protokol, koneksi, host, port, bidirectional, aktif)
VALUES (3, 'Urine analyzer (serial)', '-', 'ASTM', 'SERIAL', NULL, 'COM3@9600', 0, 0)
ON DUPLICATE KEY UPDATE nama=VALUES(nama);

-- Mapping kode parameter di alat -> tes di LIS
INSERT IGNORE INTO alat_test_map (alat_id, kode_alat, test_id, faktor)
SELECT 1, 'WBC', id, 1 FROM lab_test WHERE kode='WBC' UNION ALL
SELECT 1, 'HGB', id, 1 FROM lab_test WHERE kode='HGB' UNION ALL
SELECT 1, 'HCT', id, 1 FROM lab_test WHERE kode='HCT' UNION ALL
SELECT 1, 'PLT', id, 1 FROM lab_test WHERE kode='PLT' UNION ALL
SELECT 2, 'GLU', id, 1 FROM lab_test WHERE kode='GDS';

-- Nilai rujukan hematokrit (melengkapi data awal di lis_schema.sql)
INSERT INTO nilai_rujukan (test_id, jk, nilai_min, nilai_max, kritis_min, kritis_max, teks_rujukan)
SELECT id, 'L', 40.0, 48.0, 20.0, 60.0, '40.0 - 48.0' FROM lab_test
 WHERE kode='HCT' AND NOT EXISTS (SELECT 1 FROM nilai_rujukan r JOIN lab_test t ON t.id=r.test_id WHERE t.kode='HCT' AND r.jk='L')
UNION ALL
SELECT id, 'P', 37.0, 43.0, 20.0, 60.0, '37.0 - 43.0' FROM lab_test
 WHERE kode='HCT' AND NOT EXISTS (SELECT 1 FROM nilai_rujukan r JOIN lab_test t ON t.id=r.test_id WHERE t.kode='HCT' AND r.jk='P');
