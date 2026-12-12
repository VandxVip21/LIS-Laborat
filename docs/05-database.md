# 5. Database

Skema lengkap ada di `sql/00_lis_schema.sql` (MySQL 8 / MariaDB 10.6+). Dokumen ini hanya membahas bagian yang berhubungan dengan service ini dan dashboard laporan.

## Peta tabel

| Kelompok | Tabel | Dipakai service ini |
|---|---|---|
| User & akses | `roles`, `users` | Baca `users` (cari user sistem `interface`) |
| Master pasien & pengirim | `pasien`, `dokter`, `unit`, `penjamin` | Baca `pasien` (jenis kelamin & umur untuk rujukan, data untuk balasan query) |
| Master pemeriksaan | `lab_kategori`, `spesimen_tipe`, `lab_test`, `lab_test_panel`, `nilai_rujukan` | Baca |
| Alat | `alat`, `alat_test_map` | Baca |
| Order | `lab_order`, `lab_order_item` | Baca, dan ubah `lab_order.status` |
| Spesimen | `spesimen` | Baca (cari barcode) |
| Hasil | `hasil`, `hasil_riwayat` | **Tulis** |
| Nilai kritis | `nilai_kritis_lapor` | Tidak |
| Log alat | `instrument_message` | **Tulis** |
| QC | `qc_material`, `qc_hasil` | Tidak |
| Integrasi | `integrasi_outbox` | Tidak |
| Audit umum | `audit_log` | Tidak |

Tabel yang tertulis "Tidak" diisi oleh aplikasi web LIS (di luar repo ini). Data di tabel tersebut tetap dipakai oleh dashboard laporan.

## Apa yang ditulis service

### `instrument_message`

Satu baris untuk setiap pesan yang masuk dari alat (`arah='IN'`) dan setiap balasan host query (`arah='OUT'`).

| Kolom | Isi |
|---|---|
| `payload` | Pesan mentah. Untuk ASTM, isi frame sudah digabung tanpa karakter kontrol |
| `barcode` | Barcode pertama di pesan |
| `status_parse` | `BARU` saat dicatat, lalu `OK`, `TIDAK_DIKENAL` (tidak ada barcode yang dikenal), atau `GAGAL` (tidak bisa di-parse atau gagal disimpan) |
| `error_msg` | Catatan, mis. `barcode tidak dikenal: X`, `RBC: kode alat belum dimapping`, `HGB: sudah verifikasi, tidak ditimpa`, `query`, `tanpa hasil`. Dipotong pada 255 karakter |

Pesan berstatus `OK` bisa saja tetap punya `error_msg`, yaitu bila sebagian parameter dilewati.

Dua perilaku yang perlu diketahui saat membuat laporan dari tabel ini:

- Baris `arah='OUT'` (balasan host query) **tidak pernah diperbarui** dan tetap berstatus `BARU`. Saring dengan `arah='IN'` bila mencari pesan yang macet.
- Pesan host query yang masuk (`error_msg='query'`) tidak mengisi kolom `barcode`. Barcode yang ditanyakan ada di baris `OUT` pasangannya.

Isi tabel setelah uji coba: host query, balasannya, hasil ASTM dengan satu kode belum dimapping, hasil HL7, dan barcode tidak dikenal.

![Isi tabel instrument_message setelah uji coba](images/db-instrument-message.png)

### `hasil`

Baris per parameter per order (kunci unik `order_id, test_id`). Bila belum ada, dibuat. Bila sudah ada dan statusnya `KOSONG`/`DRAFT`, ditimpa. Kolom yang diisi: `nilai`, `nilai_numerik`, `satuan`, `rujukan_teks`, `flag`, `spesimen_id`, `sumber='ALAT'`, `alat_id`, `status='DRAFT'`, `input_by` (user sistem), `input_at=NOW()`.

![Isi tabel hasil setelah uji coba](images/db-hasil.png)

### `hasil_riwayat`

Ditulis bila nilai hasil DRAFT berubah karena run ulang, dengan `alasan = 'Hasil ulang dari alat <nama alat>'`.

### `lab_order.status`

Diubah menjadi `PROSES` bila sebelumnya `ORDER`, `SAMPLING`, atau `DITERIMA`, dan minimal satu parameter tersimpan.

## User database

| User | Hak | Untuk |
|---|---|---|
| `lis_interface` | `SELECT` semua tabel `lis`; `INSERT, UPDATE` pada `instrument_message` dan `hasil`; `INSERT` pada `hasil_riwayat`; `UPDATE (status)` pada `lab_order` | Service ini |
| `lis_dashboard` (disarankan) | `SELECT` semua tabel `lis` | Dashboard & laporan |

Perintah SQL pembuatannya ada di [02-instalasi.md](02-instalasi.md) dan di awal [`sql/dashboard-laporan.sql`](sql/dashboard-laporan.sql).

## Zona waktu

Semua waktu (`input_at`, `waktu`, `tgl_order`, dll.) diisi oleh `NOW()` atau `CURRENT_TIMESTAMP` di **server database**, dan query laporan memakai `CURDATE()`/`NOW()` dari server yang sama. Karena itu zona waktu server database harus sama dengan jam operasional lab.

Periksa dengan:

```sql
SELECT @@global.time_zone, @@system_time_zone, NOW();
```

Bila hasilnya UTC padahal lab di WIB, laporan "hari ini" baru berganti pukul 07.00 pagi dan TAT malam hari terlihat salah tanggal. Perbaiki dengan salah satu cara:

- set zona waktu sistem operasi server database ke zona lokal, lalu restart MySQL;
- tambahkan `default-time-zone = '+07:00'` (WIB; WITA `+08:00`, WIT `+09:00`) di bagian `[mysqld]` file konfigurasi MySQL;
- untuk container Docker, jalankan dengan `-e TZ=Asia/Jakarta`.

Hal ini ditemukan saat uji coba: MySQL di container tanpa `TZ` mencatat `00:51` padahal jam PC `07:51` WIB.

## Indeks yang disarankan untuk dashboard

Skema saat ini cukup untuk volume kecil. Bila data sudah ratusan ribu baris dan query dashboard terasa lambat, periksa dengan `EXPLAIN` lalu pertimbangkan indeks berikut:

```sql
-- D9 status alat & D10 pesan bermasalah: filter per alat dan waktu
CREATE INDEX idx_msg_alat_waktu ON instrument_message (alat_id, waktu);
-- Laporan periode berdasarkan tanggal order (indeks yang ada diawali kolom status)
CREATE INDEX idx_order_tgl ON lab_order (tgl_order);
-- Laporan hasil per periode, nilai kritis, beban kerja alat
CREATE INDEX idx_hasil_input ON hasil (input_at);
CREATE INDEX idx_hasil_flag_input ON hasil (flag, input_at);
-- TAT: waktu validasi per item
CREATE INDEX idx_hasil_item_valid ON hasil (order_item_id, validated_at);
```

Setiap indeks tambahan sedikit memperlambat INSERT/UPDATE oleh service, jadi tambahkan hanya yang terbukti dibutuhkan.
