-- =====================================================================
-- Query dashboard & laporan LIS (MySQL 8 / MariaDB 10.6+)
-- Penjelasan setiap query ada di docs/07-dashboard-laporan.md (nomor D1, D2, ...).
--
-- Semua query hanya membaca (SELECT). Jalankan dengan user read-only, mis.:
--   CREATE USER 'lis_dashboard'@'%' IDENTIFIED BY '...';
--   GRANT SELECT ON lis.* TO 'lis_dashboard'@'%';
--
-- Periode laporan diatur lewat dua variabel. @sampai bersifat eksklusif.
-- =====================================================================
USE lis;

SET @dari   = CURDATE();                      -- contoh bulanan: '2026-12-01'
SET @sampai = CURDATE() + INTERVAL 1 DAY;     -- contoh bulanan: '2027-01-01'


-- ---------------------------------------------------------------------
-- A. OPERASIONAL HARIAN
-- ---------------------------------------------------------------------

-- D1. Ringkasan order per status (kartu angka di bagian atas dashboard)
SELECT o.status,
       COUNT(*)                 AS jumlah_order,
       SUM(o.prioritas='CITO')  AS cito
  FROM lab_order o
 WHERE o.tgl_order >= @dari AND o.tgl_order < @sampai
 GROUP BY o.status
 ORDER BY FIELD(o.status,'ORDER','SAMPLING','DITERIMA','PROSES','VERIFIKASI','VALIDASI','SELESAI','BATAL');

-- D2. Order CITO yang belum selesai, paling lama di atas.
--     target_menit = target TAT terpanjang di antara pemeriksaan yang dipesan.
SELECT o.no_lab, p.no_rm, p.nama AS pasien, u.nama AS unit, o.status,
       o.tgl_order,
       TIMESTAMPDIFF(MINUTE, o.tgl_order, NOW()) AS menit_berjalan,
       (SELECT MAX(t.tat_menit)
          FROM lab_order_item oi JOIN lab_test t ON t.id = oi.test_id
         WHERE oi.order_id = o.id AND oi.status = 'AKTIF')            AS target_menit
  FROM lab_order o
  JOIN pasien p    ON p.id = o.pasien_id
  LEFT JOIN unit u ON u.id = o.unit_id
 WHERE o.prioritas = 'CITO'
   AND o.status NOT IN ('SELESAI','BATAL')
 ORDER BY o.tgl_order;

-- D3. Hasil yang menunggu verifikasi analis / validasi dokter Sp.PK
SELECT h.status,
       COUNT(*)                         AS jumlah_parameter,
       COUNT(DISTINCT h.order_id)       AS jumlah_order,
       SUM(h.flag IN ('LL','HH'))       AS di_antaranya_kritis,
       MIN(h.input_at)                  AS input_paling_lama
  FROM hasil h
  JOIN lab_order o ON o.id = h.order_id
 WHERE o.status <> 'BATAL'
   AND h.status IN ('DRAFT','VERIFIKASI')
 GROUP BY h.status;


-- ---------------------------------------------------------------------
-- B. INDIKATOR MUTU
-- ---------------------------------------------------------------------

-- D4. Turnaround time (TAT) per pemeriksaan yang dipesan, dibanding target lab_test.tat_menit.
--     Mulai  = spesimen pertama diterima lab (spesimen.waktu_terima)
--     Selesai = parameter terakhir item itu divalidasi (hasil.validated_at)
--     Hanya item yang semua parameternya sudah divalidasi yang dihitung.
WITH terima AS (
  SELECT order_id, MIN(waktu_terima) AS t0
    FROM spesimen
   WHERE waktu_terima IS NOT NULL
   GROUP BY order_id
), selesai AS (
  SELECT order_item_id, MAX(validated_at) AS t1, SUM(validated_at IS NULL) AS belum
    FROM hasil
   GROUP BY order_item_id
), tat AS (
  SELECT oi.test_id, o.prioritas, TIMESTAMPDIFF(MINUTE, tr.t0, s.t1) AS menit
    FROM lab_order_item oi
    JOIN lab_order o ON o.id = oi.order_id
    JOIN terima tr   ON tr.order_id = o.id
    JOIN selesai s   ON s.order_item_id = oi.id
   WHERE oi.status = 'AKTIF' AND o.status <> 'BATAL' AND s.belum = 0
     AND o.tgl_order >= @dari AND o.tgl_order < @sampai
)
SELECT t.kode, t.nama, tat.prioritas,
       t.tat_menit                                   AS target_menit,
       COUNT(*)                                      AS jumlah,
       ROUND(AVG(tat.menit))                         AS rata2_menit,
       MAX(tat.menit)                                AS terlama_menit,
       SUM(tat.menit <= t.tat_menit)                 AS memenuhi_target,
       ROUND(100 * SUM(tat.menit <= t.tat_menit) / COUNT(*), 1) AS persen_memenuhi
  FROM tat
  JOIN lab_test t ON t.id = tat.test_id
 GROUP BY t.id, t.kode, t.nama, t.tat_menit, tat.prioritas
 ORDER BY persen_memenuhi, jumlah DESC;

-- D4b. TAT per fase (rata-rata menit per order), untuk melihat di mana keterlambatan terjadi.
--      Pra-analitik   : sampel diambil  -> diterima lab
--      Analitik       : diterima lab     -> hasil pertama masuk (dari alat atau manual)
--      Pasca-analitik : hasil terakhir masuk -> validasi terakhir (hanya order yang semua hasilnya tervalidasi)
--      Catatan: input_at diperbarui saat run ulang, jadi fase analitik memakai waktu run terakhir.
SELECT o.prioritas,
       COUNT(*)                                                          AS jumlah_order,
       ROUND(AVG(TIMESTAMPDIFF(MINUTE, s.ambil,  s.terima)))             AS pra_analitik_menit,
       ROUND(AVG(TIMESTAMPDIFF(MINUTE, s.terima, h.hasil_pertama)))      AS analitik_menit,
       ROUND(AVG(IF(h.belum_validasi = 0,
                    TIMESTAMPDIFF(MINUTE, h.hasil_terakhir, h.validasi_terakhir), NULL))) AS pasca_analitik_menit
  FROM lab_order o
  JOIN (SELECT order_id, MIN(waktu_ambil) AS ambil, MIN(waktu_terima) AS terima
          FROM spesimen GROUP BY order_id) s ON s.order_id = o.id
  JOIN (SELECT order_id,
               MIN(input_at)              AS hasil_pertama,
               MAX(input_at)              AS hasil_terakhir,
               MAX(validated_at)          AS validasi_terakhir,
               SUM(validated_at IS NULL)  AS belum_validasi
          FROM hasil WHERE status <> 'KOSONG' GROUP BY order_id) h ON h.order_id = o.id
 WHERE o.status <> 'BATAL'
   AND o.tgl_order >= @dari AND o.tgl_order < @sampai
 GROUP BY o.prioritas;

-- D5a. Daftar nilai kritis dan kecepatan pelaporannya
--      Hasil dianggap "tersedia" saat diverifikasi analis; bila belum, saat masuk dari alat.
SELECT o.no_lab, p.nama AS pasien, u.nama AS unit, t.nama AS pemeriksaan,
       h.nilai, h.satuan, h.flag,
       COALESCE(h.verified_at, h.input_at)  AS hasil_tersedia,
       k.waktu_lapor, k.dilaporkan_ke, k.via, k.read_back,
       TIMESTAMPDIFF(MINUTE, COALESCE(h.verified_at, h.input_at), k.waktu_lapor) AS menit_sampai_dilaporkan
  FROM hasil h
  JOIN lab_order o ON o.id = h.order_id
  JOIN pasien p    ON p.id = o.pasien_id
  JOIN lab_test t  ON t.id = h.test_id
  LEFT JOIN unit u ON u.id = o.unit_id
  LEFT JOIN nilai_kritis_lapor k
         ON k.id = (SELECT MIN(k2.id) FROM nilai_kritis_lapor k2 WHERE k2.hasil_id = h.id)
 WHERE h.flag IN ('LL','HH')
   AND h.input_at >= @dari AND h.input_at < @sampai
 ORDER BY k.waktu_lapor IS NOT NULL, hasil_tersedia;

-- D5b. Indikator nilai kritis (satu baris). Target 30 menit bisa diganti sesuai kebijakan RS.
SELECT COUNT(*)                                                     AS jumlah_kritis,
       SUM(x.waktu_lapor IS NOT NULL)                               AS sudah_dilaporkan,
       SUM(x.menit IS NOT NULL AND x.menit <= 30)                   AS dilaporkan_maks_30_menit,
       ROUND(100 * SUM(x.menit IS NOT NULL AND x.menit <= 30) / NULLIF(COUNT(*), 0), 1) AS persen_maks_30_menit,
       ROUND(100 * SUM(x.read_back = 1) / NULLIF(SUM(x.waktu_lapor IS NOT NULL), 0), 1) AS persen_read_back
  FROM (
    SELECT k.waktu_lapor, k.read_back,
           TIMESTAMPDIFF(MINUTE, COALESCE(h.verified_at, h.input_at), k.waktu_lapor) AS menit
      FROM hasil h
      LEFT JOIN nilai_kritis_lapor k
             ON k.id = (SELECT MIN(k2.id) FROM nilai_kritis_lapor k2 WHERE k2.hasil_id = h.id)
     WHERE h.flag IN ('LL','HH')
       AND h.input_at >= @dari AND h.input_at < @sampai
  ) x;

-- D6a. Angka penolakan spesimen
SELECT COUNT(*)                                          AS total_spesimen,
       SUM(s.status = 'DITOLAK')                         AS ditolak,
       ROUND(100 * SUM(s.status = 'DITOLAK') / NULLIF(COUNT(*), 0), 2) AS persen_ditolak
  FROM spesimen s
  JOIN lab_order o ON o.id = s.order_id
 WHERE o.tgl_order >= @dari AND o.tgl_order < @sampai;

-- D6b. Penolakan spesimen per alasan dan per unit pengirim
SELECT COALESCE(s.alasan_tolak, '(tanpa alasan)') AS alasan,
       COALESCE(u.nama, '(tanpa unit)')            AS unit,
       st.nama                                     AS jenis_spesimen,
       COUNT(*)                                    AS jumlah
  FROM spesimen s
  JOIN lab_order o      ON o.id = s.order_id
  JOIN spesimen_tipe st ON st.id = s.spesimen_tipe_id
  LEFT JOIN unit u      ON u.id = o.unit_id
 WHERE s.status = 'DITOLAK'
   AND o.tgl_order >= @dari AND o.tgl_order < @sampai
 GROUP BY alasan, unit, jenis_spesimen
 ORDER BY jumlah DESC;

-- D7a. Ringkasan QC per bahan kontrol (alat x tes x level x lot)
SELECT a.nama AS alat, t.kode AS tes, m.level, m.no_lot, m.tgl_expired,
       COUNT(q.id)                              AS jumlah_run,
       SUM(q.status = 'DITERIMA')               AS diterima,
       SUM(q.status = 'PERINGATAN')             AS peringatan,
       SUM(q.status = 'DITOLAK')                AS ditolak,
       m.target_mean, m.target_sd,
       ROUND(AVG(q.nilai), 4)                   AS mean_aktual,
       ROUND(STDDEV_SAMP(q.nilai), 4)           AS sd_aktual,
       ROUND(100 * STDDEV_SAMP(q.nilai) / NULLIF(AVG(q.nilai), 0), 2) AS cv_persen,
       ROUND(100 * (AVG(q.nilai) - m.target_mean) / NULLIF(m.target_mean, 0), 2) AS bias_persen
  FROM qc_material m
  JOIN alat a     ON a.id = m.alat_id
  JOIN lab_test t ON t.id = m.test_id
  LEFT JOIN qc_hasil q ON q.qc_material_id = m.id AND q.waktu >= @dari AND q.waktu < @sampai
 WHERE m.aktif = 1
 GROUP BY m.id, a.nama, t.kode, m.level, m.no_lot, m.tgl_expired, m.target_mean, m.target_sd
 ORDER BY a.nama, t.kode, m.level;

-- D7b. Titik grafik Levey-Jennings untuk satu bahan kontrol (ganti 1 dengan qc_material.id)
SET @qc_material_id = 1;
SELECT q.waktu, q.nilai, q.z_score, q.aturan_westgard, q.status, q.tindakan,
       m.target_mean,
       m.target_mean - 2 * m.target_sd AS batas_bawah_2sd,
       m.target_mean + 2 * m.target_sd AS batas_atas_2sd,
       m.target_mean - 3 * m.target_sd AS batas_bawah_3sd,
       m.target_mean + 3 * m.target_sd AS batas_atas_3sd
  FROM qc_hasil q
  JOIN qc_material m ON m.id = q.qc_material_id
 WHERE q.qc_material_id = @qc_material_id
   AND q.waktu >= @dari AND q.waktu < @sampai
 ORDER BY q.waktu;

-- D8. Perubahan hasil (audit trail): run ulang dari alat vs koreksi manual,
--     dan berapa yang diubah setelah hasil diverifikasi/divalidasi
SELECT DATE(r.waktu)                                              AS tanggal,
       COUNT(*)                                                   AS jumlah_perubahan,
       SUM(r.alasan LIKE 'Hasil ulang dari alat%')                AS run_ulang_alat,
       SUM(r.alasan IS NULL OR r.alasan NOT LIKE 'Hasil ulang dari alat%') AS koreksi_manual,
       SUM(r.status_lama IN ('VERIFIKASI','VALIDASI'))            AS diubah_setelah_verifikasi
  FROM hasil_riwayat r
 WHERE r.waktu >= @dari AND r.waktu < @sampai
 GROUP BY DATE(r.waktu)
 ORDER BY tanggal;


-- ---------------------------------------------------------------------
-- C. INTERFACING ALAT (data diisi service lis-interface)
-- ---------------------------------------------------------------------

-- D9. Status setiap alat: kapan terakhir mengirim pesan dan berapa yang bermasalah hari ini.
--     Catatan: service tidak mencatat status koneksi ke database. "Pesan terakhir" adalah
--     petunjuk terbaik bahwa alat masih tersambung.
SELECT a.id, a.nama, a.protokol, a.koneksi, COALESCE(a.host, '') AS host, a.port, a.aktif,
       a.bidirectional,
       MAX(m.waktu)                                              AS pesan_terakhir,
       TIMESTAMPDIFF(MINUTE, MAX(m.waktu), NOW())                AS menit_sejak_pesan_terakhir,
       SUM(m.arah = 'IN'  AND m.waktu >= CURDATE())              AS pesan_masuk_hari_ini,
       SUM(m.arah = 'OUT' AND m.waktu >= CURDATE())              AS balasan_query_hari_ini,
       SUM(m.status_parse = 'GAGAL'         AND m.waktu >= CURDATE()) AS gagal_hari_ini,
       SUM(m.status_parse = 'TIDAK_DIKENAL' AND m.waktu >= CURDATE()) AS barcode_tak_dikenal_hari_ini
  FROM alat a
  LEFT JOIN instrument_message m
         ON m.alat_id = a.id AND m.waktu >= CURDATE() - INTERVAL 7 DAY
 GROUP BY a.id, a.nama, a.protokol, a.koneksi, a.host, a.port, a.aktif, a.bidirectional
 ORDER BY a.aktif DESC, a.id;

-- D10a. Pesan dari alat yang perlu ditindaklanjuti
--       BARU yang lebih dari 5 menit = pesan tercatat tapi tidak pernah selesai diproses.
SELECT m.id, a.nama AS alat, m.waktu, m.barcode, m.status_parse, m.error_msg
  FROM instrument_message m
  JOIN alat a ON a.id = m.alat_id
 WHERE m.arah = 'IN'
   AND m.waktu >= @dari AND m.waktu < @sampai
   AND (   m.status_parse IN ('GAGAL','TIDAK_DIKENAL')
        OR (m.status_parse = 'BARU' AND m.waktu < NOW() - INTERVAL 5 MINUTE)
        OR m.error_msg LIKE '%belum dimapping%'
        OR m.error_msg LIKE '%tidak dipesan%')
 ORDER BY m.waktu DESC;

-- D10b. Kode parameter alat yang belum dimapping, diurutkan dari yang paling sering muncul.
--       Dibaca dari error_msg, format: "[barcode tidak dikenal: ... | ]KODE: alasan; KODE: alasan".
--       error_msg dipotong pada 255 karakter, jadi pesan dengan sangat banyak kode bisa terpotong.
WITH RECURSIVE n AS (
  SELECT 1 AS i UNION ALL SELECT i + 1 FROM n WHERE i < 40
), src AS (
  SELECT m.alat_id, SUBSTRING_INDEX(m.error_msg, ' | ', -1) AS e
    FROM instrument_message m
   WHERE m.arah = 'IN' AND m.error_msg LIKE '%belum dimapping%'
     AND m.waktu >= @dari AND m.waktu < @sampai
), item AS (
  SELECT src.alat_id,
         TRIM(SUBSTRING_INDEX(SUBSTRING_INDEX(src.e, '; ', n.i), '; ', -1)) AS isi
    FROM src
    JOIN n ON n.i <= (CHAR_LENGTH(src.e) - CHAR_LENGTH(REPLACE(src.e, '; ', ''))) / 2 + 1
)
SELECT a.nama AS alat, SUBSTRING_INDEX(item.isi, ':', 1) AS kode_alat, COUNT(*) AS muncul
  FROM item
  JOIN alat a ON a.id = item.alat_id
 WHERE item.isi LIKE '%belum dimapping%'
 GROUP BY a.nama, kode_alat
 ORDER BY muncul DESC;

-- D11. Beban kerja per alat per hari (jumlah parameter dan order yang hasilnya dari alat)
--      Hasil yang di-run ulang hanya terhitung sekali, pada waktu run terakhir.
SELECT DATE(h.input_at)            AS tanggal,
       a.nama                      AS alat,
       COUNT(*)                    AS jumlah_parameter,
       COUNT(DISTINCT h.order_id)  AS jumlah_order
  FROM hasil h
  JOIN alat a ON a.id = h.alat_id
 WHERE h.sumber = 'ALAT'
   AND h.input_at >= @dari AND h.input_at < @sampai
 GROUP BY DATE(h.input_at), a.nama
 ORDER BY tanggal, alat;

-- D12. Proporsi hasil dari alat vs input manual vs hitung, per kategori
SELECT k.nama AS kategori, h.sumber, COUNT(*) AS jumlah,
       ROUND(100 * COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY k.id), 1) AS persen_dalam_kategori
  FROM hasil h
  JOIN lab_test t     ON t.id = h.test_id
  JOIN lab_kategori k ON k.id = t.kategori_id
 WHERE h.status <> 'KOSONG'
   AND h.input_at >= @dari AND h.input_at < @sampai
 GROUP BY k.id, k.nama, h.sumber
 ORDER BY k.urutan, h.sumber;


-- ---------------------------------------------------------------------
-- D. STATISTIK & MANAJEMEN
-- ---------------------------------------------------------------------

-- D13. Volume pemeriksaan per kategori dan per pemeriksaan (yang dipesan, panel dihitung satu)
SELECT k.nama AS kategori, t.kode, t.nama AS pemeriksaan,
       COUNT(*)                    AS jumlah,
       SUM(o.prioritas = 'CITO')   AS cito
  FROM lab_order_item oi
  JOIN lab_order o    ON o.id = oi.order_id
  JOIN lab_test t     ON t.id = oi.test_id
  JOIN lab_kategori k ON k.id = t.kategori_id
 WHERE oi.status = 'AKTIF' AND o.status <> 'BATAL'
   AND o.tgl_order >= @dari AND o.tgl_order < @sampai
 GROUP BY k.id, k.nama, t.id, t.kode, t.nama
 ORDER BY k.urutan, jumlah DESC;

-- D14. Order per unit pengirim, dokter pengirim, dan penjamin
SELECT COALESCE(u.nama, '(tanpa unit)')       AS unit,
       COALESCE(u.tipe, '-')                  AS tipe_unit,
       COALESCE(d.nama, '(tanpa dokter)')     AS dokter_pengirim,
       COALESCE(j.nama, '(tanpa penjamin)')   AS penjamin,
       COUNT(*)                               AS jumlah_order
  FROM lab_order o
  LEFT JOIN unit u     ON u.id = o.unit_id
  LEFT JOIN dokter d   ON d.id = o.dokter_pengirim_id
  LEFT JOIN penjamin j ON j.id = o.penjamin_id
 WHERE o.status <> 'BATAL'
   AND o.tgl_order >= @dari AND o.tgl_order < @sampai
 GROUP BY unit, tipe_unit, dokter_pengirim, penjamin
 ORDER BY jumlah_order DESC;

-- D15. Pendapatan pemeriksaan per penjamin per hari (dari harga di lab_order_item)
SELECT DATE(o.tgl_order)                       AS tanggal,
       COALESCE(j.nama, '(tanpa penjamin)')    AS penjamin,
       COUNT(DISTINCT o.id)                    AS jumlah_order,
       SUM(oi.harga)                           AS total_rupiah
  FROM lab_order o
  JOIN lab_order_item oi ON oi.order_id = o.id AND oi.status = 'AKTIF'
  LEFT JOIN penjamin j   ON j.id = o.penjamin_id
 WHERE o.status <> 'BATAL'
   AND o.tgl_order >= @dari AND o.tgl_order < @sampai
 GROUP BY DATE(o.tgl_order), penjamin
 ORDER BY tanggal, total_rupiah DESC;

-- D16. Sebaran flag per parameter (berapa persen hasil abnormal)
SELECT t.kode, t.nama,
       COUNT(*)                              AS jumlah_hasil,
       SUM(h.flag = 'N')                     AS normal,
       SUM(h.flag = 'L')                     AS rendah,
       SUM(h.flag = 'H')                     AS tinggi,
       SUM(h.flag IN ('LL','HH'))            AS kritis,
       SUM(h.flag = 'A')                     AS abnormal_teks,
       ROUND(100 * SUM(h.flag IN ('L','H','LL','HH','A')) / COUNT(*), 1) AS persen_abnormal
  FROM hasil h
  JOIN lab_test t ON t.id = h.test_id
 WHERE h.status <> 'KOSONG'
   AND h.input_at >= @dari AND h.input_at < @sampai
 GROUP BY t.id, t.kode, t.nama
 ORDER BY persen_abnormal DESC;

-- D17. Antrian kirim ke SIMRS dan SATUSEHAT
SELECT x.tujuan, x.resource, x.status,
       COUNT(*)             AS jumlah,
       MAX(x.percobaan)     AS percobaan_terbanyak,
       MIN(x.updated_at)    AS paling_lama_tertahan
  FROM integrasi_outbox x
 GROUP BY x.tujuan, x.resource, x.status
 ORDER BY x.tujuan, x.resource, FIELD(x.status, 'GAGAL', 'ANTRI', 'TERKIRIM');
