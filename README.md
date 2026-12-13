# LIS Interface: penghubung alat lab ke LIS

Service Node.js yang menerima hasil dari alat laboratorium lalu menulisnya ke database LIS (tabel `hasil`).
Daftar alat dibaca dari tabel `alat`, jadi menambah alat cukup lewat database, tanpa mengubah kode.

Dokumentasi lengkap (arsitektur, instalasi, konfigurasi, protokol, database, troubleshooting, rancangan dashboard laporan, inventory) ada di folder [`docs/`](docs/README.md).

Aplikasi web LIS (backend Python/FastAPI di [`backend/`](backend/), frontend Vue di [`frontend/`](frontend/), PostgreSQL) untuk registrasi, sampling, penerimaan, input, verifikasi, validasi, QC harian, penyimpanan sampel, dan cetak hasil dijelaskan di [`docs/08-aplikasi-web.md`](docs/08-aplikasi-web.md). Pemasangan di server produksi (HTTPS, backup terenkripsi, uji restore) ada di [`docs/09-deploy-produksi.md`](docs/09-deploy-produksi.md), dan pengendalian internal, SOP, serta daftar uji penerimaan di [`docs/10-pengendalian-dan-sop.md`](docs/10-pengendalian-dan-sop.md).

**Memakai aplikasi web?** Hasil dari analyzer masuk lewat layanan interfacing Python di backend (`lis alat jalankan`), yang menulis langsung ke database aplikasi web dan sudah punya profil untuk Sysmex XN/XP, Mindray BC/BS, Erba XL, dan Snibe Maglumi. Panduannya di [`docs/11-interfacing-alat.md`](docs/11-interfacing-alat.md). Service Node.js di bawah ini adalah versi awal yang menulis ke MySQL dan tidak perlu dijalankan bersama aplikasi web.

**Inventory laboratorium.** Aplikasi web juga mencatat stok reagen, kontrol, BMHP, dan rapid test per lot dan tanggal kedaluwarsa (FEFO). Stok berkurang otomatis saat hasil dari alat, tabung, dan QC tercatat; pesan alat yang dikirim ulang tidak memotong dua kali, dan hasil pasien tidak pernah tertahan karena stok. Tersedia buka vial dengan label, log suhu pagi/sore, permintaan dan penerimaan barang dengan karantina, opname bulanan, berita acara pemusnahan, laporan Excel/PDF, dan dua peran baru (koordinator lab, admin logistik). Panduannya di [`docs/12-inventory.md`](docs/12-inventory.md).

![Ringkasan inventory laboratorium](docs/images/web-inventory.png)

| Protokol | Dukungan |
|---|---|
| ASTM E1381 / LIS1-A (ENQ, ACK, frame, checksum, EOT) | Terima hasil, kirim balasan host query |
| ASTM E1394 / LIS2-A2 (record H, P, O, R, Q, L) | Parsing hasil dan query |
| ASTM tanpa framing (alat langsung kirim `H|...`) | Terdeteksi otomatis |
| HL7 v2.x lewat MLLP (ORU^R01) | Terima hasil, balas ACK |

| Koneksi (`alat.koneksi`) | Isi kolom |
|---|---|
| `TCP_SERVER`: alat menyambung ke PC LIS (paling umum) | `port` = port dengar, mis. `5100` |
| `TCP_CLIENT`: PC LIS menyambung ke alat | `host` = IP alat, `port` = port alat |
| `SERIAL`: kabel RS-232 / USB-serial | `port` = `COM3@9600` atau `/dev/ttyUSB0@9600` |
| `FOLDER`: alat menaruh file hasil | `host` = path folder |

## Alur data

1. Pesan dari alat disimpan mentah di `instrument_message` (arah `IN`).
2. Barcode dicari di `spesimen.barcode`. Bila tidak ada, dicoba sebagai `lab_order.no_lab`.
3. Kode parameter alat diterjemahkan lewat `alat_test_map` (kode yang belum dimapping dilewati dan dicatat).
4. Hanya parameter yang memang dipesan di order itu yang disimpan (panel dibuka jadi parameternya).
5. Nilai dibulatkan sesuai `lab_test.desimal`, dikali `faktor` bila perlu konversi satuan.
6. Flag dihitung dari `nilai_rujukan` menurut jenis kelamin dan umur (LL/HH didahulukan). Bila tidak ada rujukan, dipakai flag dari alat.
7. Baris `hasil` diisi dengan `sumber='ALAT'`, `status='DRAFT'`, lalu `lab_order.status` menjadi `PROSES`.
8. Hasil yang sudah `VERIFIKASI`/`VALIDASI` tidak pernah ditimpa. Nilai DRAFT yang berubah karena run ulang dicatat di `hasil_riwayat`.
9. Status pesan diperbarui: `OK`, `TIDAK_DIKENAL` (barcode tidak ada), atau `GAGAL`, dengan catatan di `error_msg`.

Untuk alat dua arah (`alat.bidirectional=1`), saat alat mengirim record `Q` (host query), LIS membalas daftar kode tes yang dipesan untuk barcode itu, dan balasannya juga dicatat (arah `OUT`).

## Pemasangan

```bash
# 1. Database (sekali saja)
mysql -u root -p < sql/00_lis_schema.sql
mysql -u root -p < sql/01_alat_dan_user_interface.sql   # user sistem + contoh alat & mapping
# mysql -u root -p < sql/02_data_contoh.sql             # hanya untuk uji coba

# 2. Service
npm install                 # serialport ikut terpasang bila memungkinkan (opsional)
cp .env.example .env        # isi koneksi database
npm start
```

Disarankan membuat user database khusus dengan hak terbatas:

```sql
CREATE USER 'lis_interface'@'%' IDENTIFIED BY 'password_kuat';
GRANT SELECT ON lis.* TO 'lis_interface'@'%';
GRANT INSERT, UPDATE ON lis.instrument_message TO 'lis_interface'@'%';
GRANT INSERT, UPDATE ON lis.hasil TO 'lis_interface'@'%';
GRANT INSERT ON lis.hasil_riwayat TO 'lis_interface'@'%';
GRANT UPDATE (status) ON lis.lab_order TO 'lis_interface'@'%';
```

Agar jalan terus dan hidup lagi setelah PC restart, gunakan PM2 (`npm i -g pm2`, `pm2 start src/index.js --name lis-interface`, `pm2 save`, lalu `pm2-startup` di Windows atau `pm2 startup` di Linux).

## Uji tanpa alat fisik

Jalankan service, lalu di terminal lain:

```bash
node tools/simulator.js --proto astm --port 5100 --barcode 2612110014-01 --query   # host query + hasil hematologi
node tools/simulator.js --proto hl7  --port 5200 --barcode 2612110014-02           # hasil kimia lewat HL7
node tools/simulator.js --proto astm --port 5100 --file pesan_dari_alat.astm        # kirim ulang pesan asli alat
```

Uji otomatis:

```bash
npm test                                   # protokol, parser, flag
RUN_E2E=1 DB_USER=... DB_PASS=... npm test  # plus uji ujung ke ujung ke database (butuh sql/02)
```

## Menyambungkan alat baru

1. Minta **manual interface / host interface specification** dari vendor, lalu minta teknisi mengaktifkan output LIS di alat.
2. Tambah baris di `alat` (protokol, koneksi, port) dan isi `alat_test_map` sesuai kode parameter di manual.
3. Samakan format barcode label tabung dengan `spesimen.barcode`.
4. Uji satu sampel. Bila hasil tidak masuk, lihat `instrument_message`: payload mentah dan `error_msg` menunjukkan apa yang terjadi.
5. Untuk alat dua arah, sesuaikan format kode tes di balasan query lewat `.env`, mis. `ASTM_TEST_FORMAT_1=^^^^{code}^1` untuk alat id 1.

Setiap merek punya variasi kecil walaupun sama-sama "ASTM". Parser sudah toleran terhadap posisi barcode dan kode tes yang berbeda (mengambil komponen terpanjang sebagai barcode, mencoba setiap komponen kode tes terhadap mapping), tapi tetap cocokkan dengan manual alat Anda.

## Batasan versi ini

- Host query HL7 (QRY^Q02 / DSR^Q03, dipakai sebagian alat kimia Mindray) belum didukung. Hasil HL7 (ORU^R01) sudah.
- Pengiriman worklist ke alat tanpa diminta (download order) belum ada. Yang ada adalah membalas query dari alat.
- Hasil berupa gambar/histogram (OBX tipe ED) diabaikan.

## Struktur

```
src/astm/link.js         lapisan link ASTM E1381 (ENQ/ACK, frame, checksum, kirim & terima)
src/astm/records.js      parser record ASTM E1394 + balasan host query
src/hl7/hl7.js           MLLP, parser ORU^R01, pembuat ACK
src/services/flag.js     angka, flag rujukan, flag alat
src/services/labService.js  logika simpan ke database LIS
src/transport.js         TCP server/client, serial, folder
src/connector.js         satu alat = satu transport + protokol
src/index.js             titik masuk service
tools/simulator.js       simulator alat (ASTM & HL7)
sql/                     user sistem, contoh alat & mapping, data uji
test/                    uji otomatis
```
