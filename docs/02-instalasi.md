# 2. Instalasi & menjalankan

Kebutuhan:

- Node.js 18 atau lebih baru
- MySQL 8 atau MariaDB 10.6+
- Untuk alat serial: paket `serialport` (dipasang otomatis oleh `npm install` bila bisa dikompilasi di PC itu)

## Produksi

### 1. Database (sekali saja)

```bash
mysql -u root -p < sql/00_lis_schema.sql
mysql -u root -p < sql/01_alat_dan_user_interface.sql   # user sistem "interface" + contoh alat & mapping
```

`sql/02_data_contoh.sql` **hanya untuk uji coba**. Jangan dijalankan di database produksi.

Buat user database khusus untuk service, dengan hak terbatas:

```sql
CREATE USER 'lis_interface'@'%' IDENTIFIED BY 'password_kuat';
GRANT SELECT ON lis.* TO 'lis_interface'@'%';
GRANT INSERT, UPDATE ON lis.instrument_message TO 'lis_interface'@'%';
GRANT INSERT, UPDATE ON lis.hasil TO 'lis_interface'@'%';
GRANT INSERT ON lis.hasil_riwayat TO 'lis_interface'@'%';
GRANT UPDATE (status) ON lis.lab_order TO 'lis_interface'@'%';
```

> **MySQL 8:** user baru memakai `caching_sha2_password` secara default. Driver `mysql2` menolak login tanpa TLS dengan pesan *"Server requested authentication using caching_sha2_password, which needs the server's RSA public key..."*. Pilih salah satu:
> - aktifkan TLS ke server database (paling aman), atau
> - buat user dengan `IDENTIFIED WITH mysql_native_password BY '...'` bila database hanya bisa diakses dari jaringan lokal yang tepercaya.
>
> MariaDB tidak terkena masalah ini.

### 2. Service

```bash
npm install
cp .env.example .env      # isi DB_HOST, DB_USER, DB_PASS, dst. Lihat 03-konfigurasi.md
npm start
```

Log yang menandakan service siap:

```
INFO  [Sysmex XN-350] Menunggu alat di port 5100 (ASTM)
INFO  [Mindray BS-240] Menunggu alat di port 5200 (HL7)
INFO  [main] 2 dari 2 alat berjalan
```

Bila satu alat gagal dijalankan (mis. port serial tidak ada), alat lain tetap berjalan. Service hanya berhenti total bila database tidak bisa diakses atau user sistem `interface` tidak ditemukan.

### 3. Jalan terus & hidup lagi setelah restart (PM2)

```bash
npm i -g pm2
pm2 start src/index.js --name lis-interface
pm2 save
pm2 startup          # Linux. Di Windows: npm i -g pm2-windows-startup && pm2-startup install
pm2 logs lis-interface
```

Service membaca daftar alat **saat mulai saja**. Setelah menambah atau mengubah baris di tabel `alat`/`alat_test_map`, jalankan `pm2 restart lis-interface`. Perubahan `alat_test_map` dan `nilai_rujukan` sebetulnya langsung terbaca per pesan, tetapi restart tetap disarankan agar perilakunya jelas.

## Lingkungan uji dengan Docker

Cara ini menjalankan MySQL terpisah di port 3307 sehingga tidak mengganggu MySQL lain di PC.

```bash
# 1. MySQL uji
docker run -d --name lis-mysql-dev -e MYSQL_ROOT_PASSWORD=devroot \
  -e TZ=Asia/Jakarta -p 127.0.0.1:3307:3306 mysql:8.0
# tunggu sampai siap
until docker exec lis-mysql-dev mysql -uroot -pdevroot -e 'select 1' >/dev/null 2>&1; do sleep 2; done

# 2. Skema + data contoh
for f in sql/00_lis_schema.sql sql/01_alat_dan_user_interface.sql sql/02_data_contoh.sql; do
  docker exec -i lis-mysql-dev mysql -uroot -pdevroot < "$f"
done

# 3. User service (mysql_native_password karena tanpa TLS, hanya untuk uji)
docker exec lis-mysql-dev mysql -uroot -pdevroot -e "
CREATE USER 'lis_interface'@'%' IDENTIFIED WITH mysql_native_password BY 'devpass';
GRANT SELECT ON lis.* TO 'lis_interface'@'%';
GRANT INSERT, UPDATE ON lis.instrument_message TO 'lis_interface'@'%';
GRANT INSERT, UPDATE ON lis.hasil TO 'lis_interface'@'%';
GRANT INSERT ON lis.hasil_riwayat TO 'lis_interface'@'%';
GRANT UPDATE (status) ON lis.lab_order TO 'lis_interface'@'%';"

# 4. Jalankan service
DB_PORT=3307 DB_USER=lis_interface DB_PASS=devpass npm start
```

`-e TZ=Asia/Jakarta` penting. Tanpanya MySQL di container memakai UTC, sehingga `NOW()` dan batas "hari ini" di laporan bergeser 7 jam dari jam dinding. Lihat [05-database.md](05-database.md#zona-waktu).

Membersihkan: `docker rm -f lis-mysql-dev`.

## Uji tanpa alat fisik

Dengan service berjalan, di terminal lain:

```bash
# Host query + hasil hematologi (ASTM, port 5100)
node tools/simulator.js --proto astm --port 5100 --barcode 2612110014-01 --query

# Hasil kimia lewat HL7 (port 5200)
node tools/simulator.js --proto hl7 --port 5200 --barcode 2612110014-02

# Kirim ulang pesan asli dari alat (disalin dari instrument_message.payload atau capture)
node tools/simulator.js --proto astm --port 5100 --file pesan_dari_alat.astm
```

Opsi simulator: `--proto astm|hl7`, `--host` (default `127.0.0.1`), `--port`, `--barcode`, `--query` (ASTM saja), `--file`.

Hasil yang diharapkan dengan data contoh:

```
INFO  [Sysmex XN-350] Query 2612110014-01: dikirim HGB,WBC,HCT,PLT
INFO  [Sysmex XN-350] 2612110014-01: 4 tersimpan [WBC=3.10 L, HGB=12.4, HCT=44.8 H, PLT=18 LL]; dilewati: RBC (kode alat belum dimapping)
INFO  [Mindray BS-240] 2612110014-02: 1 tersimpan [GLU=118]
```

RBC sengaja tidak dimapping di data contoh untuk memperlihatkan perilaku "kode belum dimapping".

Tampilan sebenarnya dari uji coba (database Docker di atas, 12 Des 2026):

**Simulator hematologi (ASTM) mengirim host query, lalu hasil.** LIS menjawab dengan daftar tes yang dipesan untuk barcode itu.

![Simulator ASTM: balasan host query dari LIS](images/simulator-astm-query.png)

**Simulator kimia (HL7) dan barcode yang tidak ada di LIS.** LIS membalas ACK `AA`.

![Simulator HL7 dan barcode tidak dikenal](images/simulator-hl7.png)

**Log service untuk ketiga kiriman di atas.** Nilai kritis (`LL`) dan parameter yang dilewati terlihat langsung di log.

![Log service saat menerima hasil](images/service-log.png)

Hasilnya tersimpan di tabel `hasil` sebagai DRAFT, lengkap dengan rujukan dan flag, dan order berubah menjadi `PROSES`:

![Isi tabel hasil dan lab_order setelah simulasi](images/db-hasil.png)

## Uji otomatis

```bash
npm test                                    # protokol, parser, flag (tanpa database)
RUN_E2E=1 DB_USER=... DB_PASS=... npm test  # plus uji ujung ke ujung ke database (butuh sql/02)
```

> **Jangan jalankan uji E2E ke database produksi.** Sebelum menguji, tes ini menjalankan `DELETE FROM instrument_message` (seluruh log pesan alat terhapus), menghapus `hasil_riwayat` order contoh, dan mengosongkan hasilnya. Karena itu tes juga butuh user dengan hak `DELETE`, sehingga user `lis_interface` yang terbatas tidak cukup.

Uji tanpa database:

![Hasil npm test: 10 lulus, 1 dilewati](images/uji-unit.png)

Untuk uji E2E dengan Docker di atas, buat user uji (root bawaan MySQL 8 juga memakai `caching_sha2_password`):

```bash
docker exec lis-mysql-dev mysql -uroot -pdevroot -e "
CREATE USER 'lis_test'@'%' IDENTIFIED WITH mysql_native_password BY 'devtest';
GRANT ALL ON lis.* TO 'lis_test'@'%';"
RUN_E2E=1 DB_PORT=3307 DB_USER=lis_test DB_PASS=devtest npm test   # 11 tes lulus
```

Uji E2E menjalankan service dan simulator sungguhan. Lognya juga memperlihatkan run ulang (`PLT=22 L` menimpa DRAFT) dan hasil yang sudah diverifikasi tidak ditimpa:

![Hasil uji E2E: 11 lulus](images/uji-e2e.png)

## Aplikasi web LIS

Aplikasi web (backend Python, frontend Vue, PostgreSQL) dipasang terpisah dari service di atas. Ringkasnya:

```bash
docker compose -f docker-compose.dev.yml up -d          # PostgreSQL pengembangan di port 5434
cd backend && cp .env.example .env && uv sync
uv run lis migrasi && uv run lis seed && uv run lis buat-admin admin "Admin Lab"
uv run uvicorn lis.main:app --reload --port 8000
cd ../frontend && npm install && npm run dev            # http://localhost:5173
```

Langkah lengkap untuk pengembangan dan produksi, peran pengguna, dan alur kerjanya ada di [8. Aplikasi web LIS](08-aplikasi-web.md).
