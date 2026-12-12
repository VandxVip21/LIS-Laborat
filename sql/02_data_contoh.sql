-- Data contoh untuk uji dengan simulator. Jangan dijalankan di database produksi.
-- Order 2612110014: pasien perempuan 54 th, Darah Lengkap + Glukosa Sewaktu, 2 tabung.
USE lis;

INSERT IGNORE INTO pasien (no_rm, nik, nama, jk, tgl_lahir) VALUES ('045821', '3279000000000001', 'Siti Aminah', 'P', '1972-03-15');
INSERT IGNORE INTO dokter (kode, nama, spesialis) VALUES ('D0001', 'dr. Andi', 'Umum');
INSERT IGNORE INTO unit (kode, nama, tipe) VALUES ('IGD', 'Instalasi Gawat Darurat', 'IGD');
INSERT IGNORE INTO penjamin (kode, nama) VALUES ('BPJ', 'BPJS Kesehatan');

INSERT IGNORE INTO lab_order (no_order, no_lab, pasien_id, no_rawat, dokter_pengirim_id, unit_id, penjamin_id, diagnosa_klinis, prioritas, status, sumber)
SELECT 'PL202612110014', '2612110014', p.id, '2026/12/11/000014', d.id, u.id, j.id, 'Susp. DHF', 'CITO', 'DITERIMA', 'SIMRS'
  FROM pasien p, dokter d, unit u, penjamin j
 WHERE p.no_rm='045821' AND d.kode='D0001' AND u.kode='IGD' AND j.kode='BPJ';

INSERT INTO lab_order_item (order_id, test_id, harga)
SELECT o.id, t.id, t.tarif FROM lab_order o JOIN lab_test t ON t.kode IN ('DL','GDS')
 WHERE o.no_lab='2612110014'
   AND NOT EXISTS (SELECT 1 FROM lab_order_item i WHERE i.order_id=o.id AND i.test_id=t.id);

INSERT IGNORE INTO spesimen (order_id, spesimen_tipe_id, barcode, waktu_ambil, waktu_terima, status)
SELECT o.id, s.id, CONCAT(o.no_lab, IF(s.kode='EDTA','-01','-02')), NOW(), NOW(), 'DITERIMA'
  FROM lab_order o JOIN spesimen_tipe s ON s.kode IN ('EDTA','SERUM') WHERE o.no_lab='2612110014';

-- Baris hasil kosong per parameter (normalnya dibuat aplikasi web saat order diterima)
INSERT IGNORE INTO hasil (order_id, order_item_id, test_id, status)
SELECT o.id, i.id, COALESCE(p.test_id, i.test_id), 'KOSONG'
  FROM lab_order o
  JOIN lab_order_item i ON i.order_id=o.id
  JOIN lab_test t ON t.id=i.test_id
  LEFT JOIN lab_test_panel p ON p.panel_id=t.id AND t.is_panel=1
 WHERE o.no_lab='2612110014';
