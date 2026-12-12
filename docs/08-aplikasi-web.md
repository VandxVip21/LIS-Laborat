# 8. Aplikasi web LIS

Aplikasi web untuk pekerjaan harian laboratorium: mendaftarkan pasien dan order, mencetak label barcode, mencatat sampel diambil dan diterima, mengisi hasil, melaporkan nilai kritis, verifikasi, validasi, dan mencetak hasil. Order untuk saat ini diketik petugas lab di LIS. Integrasi SIMRS (HL7) dan SATUSEHAT (FHIR) menyusul di bagian berikutnya.

| Lapisan | Teknologi | Folder |
|---|---|---|
| Backend (API) | Python 3.12+, FastAPI, SQLAlchemy 2 (async), Alembic | [`backend/`](../backend/) |
| Frontend | Vue 3, Vite, TypeScript, Naive UI | [`frontend/`](../frontend/) |
| Database | PostgreSQL 17 | skema dari migrasi Alembic |
| Identifikasi sampel | Barcode Code 128 di label tabung; pembaca barcode/RFID yang bekerja seperti keyboard | |

Database aplikasi web ini PostgreSQL dan **terpisah** dari database MySQL yang dipakai service interfacing Node.js (dokumen 1–6). Service interfacing akan dipindah ke Python dan disambungkan ke database ini pada bagian 2.

## Menjalankan untuk pengembangan

Butuh Docker, [uv](https://docs.astral.sh/uv/), dan Node.js 20.19+ atau 22.12+.

```bash
# 1. PostgreSQL (port 5434, database lis dan lis_test)
docker compose -f docker-compose.dev.yml up -d

# 2. Backend
cd backend
cp .env.example .env               # isi SECRET_KEY dengan string acak panjang
uv sync
uv run lis migrasi                 # buat semua tabel
uv run lis seed                    # data master awal: peran, kategori, tipe spesimen, pemeriksaan dasar
uv run lis seed --contoh           # opsional: pasien, dokter, unit, alat contoh (hanya pengembangan)
uv run lis buat-admin admin "Admin Lab"
uv run uvicorn lis.main:app --reload --port 8000

# 3. Frontend (terminal lain)
cd frontend
npm install
npm run dev                        # http://localhost:5173, /api diteruskan ke port 8000
```

`buat-admin` mencetak password acak satu kali. Password itu wajib diganti saat masuk pertama. Akun lain dibuat admin lewat menu **Pengguna**, atau lewat CLI:

```bash
uv run lis buat-user rina "Rina Analis" --peran ANALIS
uv run lis buat-user drhendra "dr. Hendra, Sp.PK" --peran DOKTER_PK --no-sip "SIP 503/123/2026"
```

Peran yang tersedia: `ADMIN`, `SAMPLING`, `ANALIS`, `DOKTER_PK`, `KASIR`. Nomor SIP dokter muncul di cetakan hasil.

## Menjalankan di produksi

Di produksi, backend juga melayani hasil build frontend sehingga aplikasi berjalan di satu alamat:

```bash
cd frontend && npm ci && npm run build          # hasil di frontend/dist
cd ../backend && uv sync --no-dev && uv run lis migrasi
```

Isi `backend/.env`:

```env
DATABASE_URL=postgresql+asyncpg://lis:PASSWORD@db-server:5432/lis
SECRET_KEY=string-acak-panjang
FRONTEND_DIST=/opt/lis/frontend/dist
COOKIE_SECURE=true
TZ_TAMPILAN=Asia/Jakarta
```

Jalankan `uv run uvicorn lis.main:app --host 127.0.0.1 --port 8000` di belakang reverse proxy dengan HTTPS (nginx, Caddy). `COOKIE_SECURE=true` membuat cookie sesi hanya dikirim lewat HTTPS. Dokumentasi API tersedia di `/api/docs`.

## Keamanan sesi

- Sesi disimpan di cookie `lis_sesi` (HttpOnly, SameSite=Strict). Sesi berakhir setelah 8 jam tanpa aktivitas. Pembaruan otomatis daftar Hasil dan Sampling tidak dihitung sebagai aktivitas, jadi PC yang ditinggal tetap keluar sendiri.
- Lima kali salah password mengunci akun selama 15 menit.
- Akun baru dan password yang direset admin wajib diganti saat masuk berikutnya.
- Setiap masuk, keluar, pendaftaran pasien, order, pembatalan, cetak, perubahan master, dan koreksi hasil dicatat di **Audit log**.

## Peran dan hak akses

| Pekerjaan | ADMIN | SAMPLING | ANALIS | DOKTER_PK | KASIR |
|---|:-:|:-:|:-:|:-:|:-:|
| Registrasi pasien dan order | ✓ | ✓ | ✓ | | ✓ |
| Membatalkan order atau item | ✓ | ✓ | | | |
| Sampling dan cetak label | ✓ | ✓ | ✓ | | |
| Penerimaan dan penolakan sampel | ✓ | | ✓ | | |
| Melihat hasil | ✓ | | ✓ | ✓ | |
| Mengisi hasil, lapor nilai kritis, verifikasi | | | ✓ | ✓ | |
| Validasi, kembalikan ke analis, koreksi setelah validasi | | | | ✓ | |
| Daftar order dan cetak hasil tervalidasi | ✓ | ✓ | ✓ | ✓ | ✓ |
| Master data, pengguna, pengaturan, audit log | ✓ | | | | |

Admin sengaja tidak bisa mengisi atau memvalidasi hasil: hasil hanya boleh diubah oleh tenaga lab.

## Alur kerja harian

Screenshot di bawah dibuat otomatis oleh uji ujung ke ujung (`frontend/e2e/alur-lengkap.spec.ts`) terhadap aplikasi yang sungguhan berjalan.

### 1. Registrasi

Cari pasien dengan No. RM, NIK, atau nama. Bila belum ada, daftarkan pasien baru (pasien luar atau MCU tanpa No. RM mendapat nomor otomatis). Pilih pemeriksaan dari katalog: panel seperti Darah Lengkap otomatis membuka parameternya, dan pemeriksaan yang sama tidak bisa dipesan dua kali. Pilih prioritas **CITO** untuk pasien gawat.

![Registrasi order Darah Lengkap dan Glukosa Sewaktu, prioritas CITO](images/web-registrasi.png)

Setelah disimpan, LIS membuat nomor lab (`YYMMDDnnnn`) dan satu tabung per tipe spesimen. Halaman order menampilkan status, daftar pemeriksaan, tabung, dan total biaya.

![Detail order setelah disimpan](images/web-order-detail.png)

### 2. Sampling dan label

Menu **Sampling** menampilkan order hari ini dan kemarin yang tabungnya belum semua diambil, CITO paling atas. **Cetak label** membuka dialog cetak dengan satu label per tabung. Ukuran label (bawaan 50 × 25 mm) diatur di **Pengaturan**. Setelah sampel diambil, scan barcode tabung atau tekan **Sudah diambil**.

![Daftar sampling](images/web-sampling.png)

![Label barcode Code 128 ukuran 50 × 25 mm](images/web-label.png)

### 3. Penerimaan sampel

Di lab, scan setiap tabung yang datang. Kolom scan selalu siap menerima scan berikutnya, dan hasil scan terakhir tampil besar: nama pasien, nomor lab, tipe tabung. Tabung yang tidak layak (hemolisis, lipemik, volume kurang, label salah) bisa ditolak. LIS lalu mengosongkan hasil draf dari tabung itu dan membuat tabung pengganti dengan barcode baru, misalnya `2612120001-03`.

![Penerimaan sampel](images/web-penerimaan.png)

### 4. Mengisi hasil

Menu **Hasil** punya tiga tab: Perlu diisi, Perlu verifikasi, Perlu validasi. Order CITO dan order dengan nilai kritis yang belum dilaporkan ada di atas. Daftar diperbarui tiap 30 detik.

![Daftar kerja hasil](images/web-hasil-daftar.png)

Ketik nilai lalu tekan Enter untuk pindah ke pemeriksaan berikutnya. Desimal boleh pakai koma. LIS menghitung flag dari nilai rujukan menurut jenis kelamin dan umur pasien, dan menampilkan hasil pasien sebelumnya bila ada. Flag selalu ditulis dengan huruf, tidak hanya warna: `L`/`H` di luar rujukan, `LL`/`HH` nilai kritis. Pemeriksaan hitungan (rumus) terisi sendiri.

![Input hasil: trombosit 18 ribu bertanda LL](images/web-hasil-isi.png)

Mengubah hasil yang berasal dari alat, atau yang diisi analis lain, wajib disertai alasan. Setiap perubahan tercatat dan bisa dilihat lewat tombol **Riwayat**.

### 5. Nilai kritis dan verifikasi

Hasil `LL`/`HH` harus dilaporkan ke dokter atau perawat yang merawat sebelum bisa diverifikasi. Bila belum, verifikasi ditolak dengan pesan yang menyebut kode pemeriksaannya. **Lapor nilai kritis** mencatat penerima laporan, caranya (telepon, WhatsApp, langsung, sistem), waktu, dan apakah penerima membacakan ulang nilainya.

![Laporan nilai kritis](images/web-lapor-kritis.png)

### 6. Validasi dan cetak hasil

Dokter Sp.PK memvalidasi hasil yang sudah diverifikasi. Bila ada yang perlu diulang, dokter bisa **mengembalikan** hasil ke analis dengan alasan. Setelah semua hasil divalidasi, order berstatus **Selesai**.

![Hasil divalidasi, order selesai](images/web-validasi.png)

Cetakan hasil berukuran A4, memakai kop dari **Pengaturan**, dan hanya memuat hasil yang sudah divalidasi. Bila sebagian hasil belum divalidasi, cetakan ditandai **Hasil sementara**. Nama dokter validator, nomor SIP, dan waktu validasi tercetak di bagian bawah.

![Cetakan hasil A4](images/web-cetak-hasil.png)

### Koreksi setelah validasi

Hanya dokter Sp.PK yang bisa mengoreksi hasil yang sudah divalidasi, dan alasannya wajib diisi. Nilai lama tersimpan di riwayat, hasil langsung berstatus divalidasi lagi atas nama dokter itu, dan cetakan berikutnya menandai baris tersebut "revisi ke-n". Bila nilai koreksi ternyata kritis, laporan nilai kritis harus diisi bersama koreksinya.

## Pengujian

```bash
cd backend && uv run pytest -q                 # 155 tes API dan aturan bisnis (butuh database lis_test)
cd frontend && npx vitest run                  # tes unit frontend
cd frontend && npm run build && npx playwright test   # alur lengkap di Chrome
```

Uji ujung ke ujung mengosongkan database `lis_test`, mengisinya ulang, membuat akun `sampling1`, `analis1`, dan `drpk1`, lalu menjalankan backend di port 8010 yang melayani `frontend/dist`. Skrip penyiapannya ([`backend/scripts/siapkan_e2e.py`](../backend/scripts/siapkan_e2e.py)) menolak berjalan bila nama database tidak berakhiran `_test`. Playwright memakai Google Chrome yang terpasang (`channel: 'chrome'`); ganti dengan variabel `E2E_BROWSER_CHANNEL` bila perlu.
