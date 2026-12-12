# 3. Konfigurasi & menambah alat

Konfigurasi ada di dua tempat:

- **`.env`**: koneksi database dan perilaku service di PC ini.
- **Database**: daftar alat (`alat`), terjemahan kode parameter (`alat_test_map`), nilai rujukan (`nilai_rujukan`).

## File `.env`

Salin dari `.env.example`. Semua variabel boleh juga diberikan sebagai environment variable biasa.

| Variabel | Default | Keterangan |
|---|---|---|
| `DB_HOST` | `127.0.0.1` | Alamat server database |
| `DB_PORT` | `3306` | |
| `DB_USER` | `root` | Sebaiknya `lis_interface` dengan hak terbatas, lihat [02-instalasi.md](02-instalasi.md) |
| `DB_PASS` | kosong | |
| `DB_NAME` | `lis` | |
| `DB_SOCKET` | kosong | Path socket Unix, bila tidak lewat TCP |
| `DB_POOL` | `10` | Jumlah koneksi database maksimal |
| `INTERFACE_USERNAME` | `interface` | User di tabel `users` yang tercatat sebagai penginput hasil dari alat (`hasil.input_by`) |
| `SYSTEM_USER_ID` | kosong | Isi bila ingin langsung memakai `users.id` tertentu, menggantikan `INTERFACE_USERNAME` |
| `ALAT_IDS` | kosong (semua) | Batasi alat yang dijalankan di PC ini, mis. `1,2`. Berguna bila alat tersebar di beberapa PC |
| `LISTEN_HOST` | `0.0.0.0` | Alamat dengar untuk alat `TCP_SERVER` |
| `ASTM_TEST_FORMAT` | `^^^{code}` | Format kode tes di balasan host query ASTM |
| `ASTM_TEST_FORMAT_<id>` | | Format khusus untuk alat tertentu, mis. `ASTM_TEST_FORMAT_1=^^^^{code}^1` |
| `SERIAL_BAUD` | `9600` | Baud default bila kolom `port` tidak menyebut `@baud` |
| `LOG_LEVEL` | `info` | `error`, `warn`, `info`, atau `debug` |

## Tabel `alat`

Satu baris = satu alat. Hanya baris dengan `aktif=1` yang dijalankan.

| Kolom | Isi |
|---|---|
| `nama`, `merk` | Bebas. `nama` muncul di log |
| `protokol` | `HL7` untuk HL7 v2 lewat MLLP. Nilai lain (`ASTM`, `LIS2-A2`, `FILE`, `LAINNYA`) diproses sebagai ASTM |
| `koneksi` | Lihat tabel berikut |
| `host`, `port` | Lihat tabel berikut |
| `bidirectional` | `1` = jawab host query alat dengan daftar tes yang dipesan. `0` = query dijawab "tidak ada order" |

| `koneksi` | Kapan dipakai | `host` | `port` |
|---|---|---|---|
| `TCP_SERVER` | Alat yang menyambung ke PC LIS (paling umum) | kosong | port dengar, mis. `5100` |
| `TCP_CLIENT` | PC LIS yang menyambung ke alat. Sambung ulang otomatis tiap 5 detik | IP alat | port alat |
| `SERIAL` | Kabel RS-232 atau USB-serial | kosong | `COM3@9600` atau `/dev/ttyUSB0@9600` |
| `FOLDER` | Alat menaruh file hasil di folder bersama | path folder | kosong |

Untuk `FOLDER`, folder diperiksa setiap 3 detik. File yang berhasil diproses dipindah ke subfolder `terproses/`, yang gagal ke `gagal/`, dan nama filenya diberi awalan timestamp.

## Tabel `alat_test_map`

Menerjemahkan kode parameter yang dikirim alat ke tes di LIS.

| Kolom | Isi |
|---|---|
| `alat_id` | id alat |
| `kode_alat` | Kode parameter persis seperti di manual alat, mis. `WBC`, `HGB`, `GLU`. Huruf besar/kecil tidak dibedakan |
| `test_id` | `lab_test.id` tujuan |
| `faktor` | Pengali konversi satuan. `1` bila satuan sama. Contoh: alat mengirim glukosa dalam mmol/L, LIS memakai mg/dL → `18.016` |

Kode yang tidak ada di tabel ini dilewati dan muncul di `instrument_message.error_msg`. Query D10b di [`sql/dashboard-laporan.sql`](sql/dashboard-laporan.sql) mendaftar kode-kode itu beserta frekuensinya, sehingga mudah melihat mapping mana yang masih kurang.

## Menyambungkan alat baru

1. Minta **manual interface / host interface specification** ke vendor. Minta teknisi vendor mengaktifkan output LIS di alat dan mencatat protokol, port, baud rate, dan format kode tes.
2. Tambahkan baris di `alat`:
   ```sql
   INSERT INTO alat (nama, merk, protokol, koneksi, host, port, bidirectional, aktif)
   VALUES ('Nama Alat', 'Merk', 'ASTM', 'TCP_SERVER', NULL, '5300', 0, 1);
   ```
3. Isi `alat_test_map` untuk setiap parameter alat:
   ```sql
   INSERT INTO alat_test_map (alat_id, kode_alat, test_id, faktor)
   SELECT <id_alat>, 'CREA', id, 1 FROM lab_test WHERE kode='CREA';
   ```
4. Pastikan format barcode di label tabung sama dengan `spesimen.barcode` (mis. `2612110014-01`).
5. Restart service: `pm2 restart lis-interface`. Cek log muncul `Menunggu alat di port 5300`.
6. Untuk `TCP_SERVER`, buka port itu di firewall PC LIS.
7. Uji satu sampel. Bila hasil tidak masuk, lihat [06-troubleshooting.md](06-troubleshooting.md).
8. Untuk alat dua arah, set `bidirectional=1` dan sesuaikan format kode tes di balasan query, mis. `ASTM_TEST_FORMAT_<id>=^^^^{code}^1`.

Setiap merek punya variasi kecil walaupun sama-sama "ASTM". Parser sudah toleran terhadap posisi barcode dan kode tes yang berbeda: komponen terpanjang diambil sebagai barcode, dan setiap komponen kode tes dicoba terhadap mapping. Tetap cocokkan dengan manual alat Anda.
