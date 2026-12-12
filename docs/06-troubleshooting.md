# 6. Troubleshooting

Tempat pertama yang perlu dilihat selalu **log service** (`pm2 logs lis-interface`) dan **tabel `instrument_message`**:

```sql
SELECT id, alat_id, arah, waktu, barcode, status_parse, error_msg
  FROM instrument_message ORDER BY id DESC LIMIT 20;
```

Untuk detail lebih banyak, jalankan dengan `LOG_LEVEL=debug`.

## Service tidak mau jalan

| Pesan di log | Penyebab | Solusi |
|---|---|---|
| `Server requested authentication using caching_sha2_password...` | User MySQL 8 memakai `caching_sha2_password` dan koneksi tanpa TLS | Aktifkan TLS, atau buat user dengan `mysql_native_password`. Lihat [02-instalasi.md](02-instalasi.md) |
| `Access denied for user ...` | Username/password di `.env` salah, atau user tidak boleh login dari host itu | Periksa `.env` dan `'user'@'host'` di MySQL |
| `connect ECONNREFUSED 127.0.0.1:3306` | Database mati atau port salah | Nyalakan MySQL, periksa `DB_HOST`/`DB_PORT` |
| `User "interface" tidak ada...` | `sql/01_alat_dan_user_interface.sql` belum dijalankan | Jalankan, atau isi `SYSTEM_USER_ID` |
| `Tidak ada alat aktif di tabel alat` | Semua `alat.aktif=0`, atau `ALAT_IDS` tidak cocok | Periksa tabel `alat` dan `.env` |
| `Alat X gagal dijalankan: listen EADDRINUSE` | Port sudah dipakai program lain (atau service berjalan dua kali) | `ss -ltnp` / `netstat -ano`, hentikan yang dobel |
| `Paket "serialport" belum terpasang` | `serialport` gagal dipasang saat `npm install` | `npm install serialport` (Windows butuh build tools bila tidak ada binary siap pakai) |

## Alat tidak tersambung

- **`TCP_SERVER`**: log harus menampilkan `Sesi baru <ip>:<port>` saat alat menyambung. Bila tidak muncul, periksa IP PC LIS dan port yang diisi di alat, kabel, dan firewall PC LIS. Dari PC lain di jaringan yang sama, uji dengan `telnet <ip-pc-lis> 5100` atau `nc -vz <ip-pc-lis> 5100`.
- **`TCP_CLIENT`**: log `Gagal/terputus dari <ip>:<port>` berulang setiap 5 detik berarti alat tidak bisa dijangkau atau port alat salah.
- **`SERIAL`**: pastikan nama port benar (`COM3`, `/dev/ttyUSB0`), baud rate sama dengan alat, dan di Linux user service punya akses (`sudo usermod -aG dialout <user>`, lalu login ulang). Bila data masuk tapi berantakan, biasanya baud rate atau pengaturan parity/stop bit tidak cocok.
- Kueri D9 di dashboard menampilkan kapan terakhir setiap alat mengirim pesan.

## Hasil tidak masuk ke LIS

Cari pesannya di `instrument_message` lalu lihat `status_parse` dan `error_msg`:

![Contoh isi instrument_message: TIDAK_DIKENAL dan kode belum dimapping](images/db-instrument-message.png)

| `status_parse` / `error_msg` | Arti | Solusi |
|---|---|---|
| Tidak ada baris sama sekali | Pesan tidak pernah sampai ke service | Lihat bagian "Alat tidak tersambung" |
| `BARU` dan tidak berubah | Service berhenti atau error di tengah proses | Lihat log pada waktu yang sama |
| `TIDAK_DIKENAL`, `barcode tidak dikenal: X` | Barcode tidak ada di `spesimen.barcode` maupun `lab_order.no_lab`/`no_order` | Samakan format label barcode. Periksa apakah spesimen sudah dibuat untuk order itu |
| `GAGAL`, `parse: ...` | Pesan tidak bisa dibaca | Bandingkan `payload` dengan manual alat |
| `GAGAL` dengan pesan error database | Gagal menyimpan (hak akses, koneksi putus, dll.) | Lihat log. Periksa hak user `lis_interface` |
| `OK`, `KODE: kode alat belum dimapping` | Kode parameter alat belum ada di `alat_test_map` | Tambahkan mapping. Kueri D10b mendaftar semua kode yang belum dimapping |
| `OK`, `KODE: tidak dipesan di order ini` | Alat mengirim parameter yang tidak dipesan | Normal untuk alat yang selalu mengirim semua parameter. Bila seharusnya dipesan, periksa `lab_order_item` dan isi panel di `lab_test_panel` |
| `OK`, `KODE: sudah verifikasi, tidak ditimpa` | Hasil sudah diverifikasi/divalidasi sebelum alat mengirim ulang | Disengaja. Batalkan verifikasi di aplikasi web bila memang perlu hasil baru |
| `OK`, `KODE: nilai kosong` | Alat mengirim parameter tanpa nilai | Periksa sampel/alat |
| `OK`, `*: order dibatalkan` | Order sudah `BATAL` | Disengaja |

Untuk mengulang pesan yang sudah diperbaiki penyebabnya (mis. mapping baru ditambahkan), simpan `payload`-nya ke file lalu kirim ulang:

```bash
mysql -N -r -e "SELECT payload FROM lis.instrument_message WHERE id=123" > pesan.astm
node tools/simulator.js --proto astm --port 5100 --file pesan.astm
```

Opsi `-r` wajib. Tanpanya `mysql` menggandakan backslash, sehingga header `H|\^&` menjadi `H|\\^&` dan pesan tidak lagi terbaca dengan benar.

## Host query tidak dijawab atau alat tidak memeriksa tes apa pun

- Pastikan `alat.bidirectional=1`. Bila `0`, LIS selalu menjawab "tidak ada order".
- Log `Query <barcode>: tidak ada order` berarti barcode tidak dikenal, order batal, tidak ada parameter yang punya mapping di alat itu, atau semua parameternya sudah diverifikasi.
- Bila log `Query <barcode>: dikirim ...` muncul tapi alat tetap tidak memeriksa, format kode tes kemungkinan tidak cocok dengan yang diharapkan alat. Sesuaikan `ASTM_TEST_FORMAT_<id>` sesuai manual alat. Balasan yang dikirim bisa dilihat di `instrument_message` dengan `arah='OUT'`.
- `Alat juga sedang mengirim (kontensi ENQ)` atau `Timeout menunggu balasan alat`: alat tidak siap menerima saat LIS mengirim. Biasanya hilang sendiri. Bila sering terjadi, periksa pengaturan timeout di alat.

## Flag tidak sesuai

- Flag dihitung dari `nilai_rujukan` yang cocok dengan jenis kelamin pasien dan umur dalam hari. Rujukan khusus jenis kelamin didahulukan dari `jk='S'`, lalu rentang umur yang paling sempit.
- Bila tidak ada rujukan yang cocok, flag dari alat yang dipakai.
- Hasil teks (mis. `Positif`) tidak diberi flag dari rujukan, hanya dari alat.
- Periksa `alat_test_map.faktor`: konversi satuan yang salah membuat semua hasil tampak tinggi/rendah.
