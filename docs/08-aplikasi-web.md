# 8. Aplikasi web LIS

Aplikasi web untuk pekerjaan harian laboratorium: mendaftarkan pasien dan order, mencetak label barcode, mencatat sampel diambil dan diterima, mengisi hasil, melaporkan nilai kritis, verifikasi, QC harian, validasi, mencetak hasil ber-QR, dan mencatat penyimpanan sampel. Pengendalian internal (pemisahan tugas, audit log berantai hash, dan lainnya) dijelaskan di [dokumen 10](10-pengendalian-dan-sop.md). Order untuk saat ini diketik petugas lab di LIS. Integrasi SIMRS (HL7) dan SATUSEHAT (FHIR) menyusul di bagian berikutnya.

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

`buat-admin` mencetak password acak satu kali. Password itu wajib diganti saat masuk pertama (lihat [Akun dan keamanan](#akun-dan-keamanan)). Akun lain dibuat admin lewat menu **Pengguna**, atau lewat CLI:

```bash
uv run lis buat-user rina "Rina Analis" --peran ANALIS
uv run lis buat-user drhendra "dr. Hendra, Sp.PK" --peran DOKTER_PK --no-sip "SIP 503/123/2026"
```

Peran yang tersedia: `ADMIN`, `SAMPLING`, `ANALIS`, `DOKTER_PK`, `KASIR`, serta `KOORDINATOR` dan `LOGISTIK` untuk modul inventory. Nomor SIP dokter muncul di cetakan hasil.

## Menjalankan di produksi

Di produksi, backend juga melayani hasil build frontend sehingga aplikasi berjalan di satu alamat lewat HTTPS. Langkah lengkapnya (deploy key server, `.env`, peran database `lis_app`, systemd, Caddy/nginx, backup terenkripsi, uji restore, pembaruan versi) ada di [dokumen 9](09-deploy-produksi.md). Dokumentasi API tersedia di `/api/docs`.

## Akun dan keamanan

- **Password** minimal 10 karakter, berisi huruf dan angka, tidak memuat username, bukan password umum, dan tidak sama dengan 4 password terakhir. Password kedaluwarsa setelah 90 hari (diatur di **Pengaturan**). Akun baru dan password yang direset admin wajib diganti saat masuk berikutnya.
- **Kunci akun.** Lima kali salah password mengunci akun selama 15 menit. Admin bisa membuka kunci lebih awal lewat **Buka kunci**.
- **Sesi** disimpan di cookie `lis_sesi` (HttpOnly, SameSite=Strict) dan berakhir setelah 8 jam tanpa aktivitas. Pembaruan otomatis daftar Hasil dan Sampling tidak dihitung sebagai aktivitas, jadi PC yang ditinggal tetap keluar sendiri.
- **Audit log** mencatat masuk, keluar, pendaftaran dan pembukaan data pasien, order, pembatalan, cetak, verifikasi, validasi, koreksi, QC, penyimpanan sampel, dan perubahan master. Setiap baris dirangkai dengan hash SHA-256 dan database menolak perubahan atau penghapusan baris audit. Panel di atas menu **Audit log** menunjukkan apakah rantainya masih utuh.

![Audit log dengan panel integritas rantai hash](images/web-audit.png)

Menu **Pengguna** menampilkan login terakhir dan akun yang terkunci. Saklar **Hanya akun aktif yang tidak dipakai lebih dari N hari** menyaring akun yang tidak login lebih lama dari batas di Pengaturan, untuk tinjauan akses bulanan.

![Daftar pengguna](images/web-pengguna.png)

## Peran dan hak akses

| Pekerjaan | ADMIN | SAMPLING | ANALIS | DOKTER_PK | KASIR |
|---|:-:|:-:|:-:|:-:|:-:|
| Registrasi pasien dan order | ✓ | ✓ | ✓ | | ✓ |
| Membatalkan order atau item | ✓ | ✓ | | | |
| Sampling dan cetak label | ✓ | ✓ | ✓ | | |
| Penerimaan dan penolakan sampel | ✓ | | ✓ | | |
| Penyimpanan dan pemusnahan sampel | ✓ | | ✓ | | |
| Melihat hasil | ✓ | | ✓ | ✓ | |
| Mengisi hasil, lapor nilai kritis, verifikasi | | | ✓ | ✓ | |
| Input hasil QC | ✓ | | ✓ | ✓ | |
| Validasi, kembalikan ke analis, koreksi setelah validasi | | | | ✓ | |
| Daftar order dan cetak hasil tervalidasi | ✓ | ✓ | ✓ | ✓ | ✓ |
| Master data, pengguna, pengaturan, audit log | ✓ | | | | |

Admin sengaja tidak bisa mengisi atau memvalidasi hasil: hasil hanya boleh diubah oleh tenaga lab. Selain peran, berlaku **pemisahan tugas**: orang yang mengisi hasil tidak bisa memverifikasinya, dan orang yang memverifikasi tidak bisa memvalidasinya. Dokter Sp.PK tidak bisa membuka data lengkap pasien, hanya hasil. Matriks lengkap dan prosedurnya ada di [dokumen 10](10-pengendalian-dan-sop.md).

`KOORDINATOR` (koordinator lab) mendapat semua akses `ANALIS` pada tabel di atas, ditambah fungsi kepala ruang inventory. `LOGISTIK` (admin logistik) hanya membuka menu Inventory. Hak akses inventory per peran ada di [dokumen 12](12-inventory.md#peran-dan-akses).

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

Hasil dari analyzer yang tersambung masuk sendiri berstatus Draf, dengan flag yang dihitung dengan aturan yang sama. Status sambungan alat dan pesan yang tidak bisa disimpan otomatis ada di menu **Alat lab** ([dokumen 11](11-interfacing-alat.md)).

Mengubah hasil yang berasal dari alat, atau yang diisi analis lain, wajib disertai alasan. Setiap perubahan tercatat dan bisa dilihat lewat tombol **Riwayat**.

Nilai yang mustahil secara fisiologis (misalnya hemoglobin 45 g/dL) harus dikonfirmasi dulu, dan konfirmasinya tercatat di audit log. Bila hasil berubah jauh dari hasil pasien sebelumnya (delta check), tanda **Δ** muncul dan verifikator harus menyatakan sudah meninjau perubahannya. Batas mustahil dan batas delta diatur per pemeriksaan di **Master data**.

### 5. Nilai kritis dan verifikasi

Hasil `LL`/`HH` harus dilaporkan ke dokter atau perawat yang merawat sebelum bisa diverifikasi. Bila belum, verifikasi ditolak dengan pesan yang menyebut kode pemeriksaannya. Nilai kritis yang belum dilaporkan lewat dari batas menit (bawaan 30) naik ke paling atas daftar kerja dan memunculkan spanduk merah di semua halaman. **Lapor nilai kritis** mencatat penerima laporan, caranya (telepon, WhatsApp, langsung, sistem), waktu, dan apakah penerima membacakan ulang nilainya.

![Laporan nilai kritis](images/web-lapor-kritis.png)

Verifikasi harus dilakukan orang lain, bukan analis yang mengisi hasil. Bila dicoba sendiri, LIS menolak dengan pesan "Verifikasi harus dilakukan orang lain".

### QC harian

Sebelum hasil pasien dikeluarkan, analis menjalankan bahan kontrol dan mengisi nilainya di menu **QC harian**. LIS menghitung z-score terhadap target bahan kontrol, menerapkan aturan Westgard (tolak pada 1-3s, 2-2s, R-4s, 4-1s, 10x; peringatan pada 1-2s), dan menggambar grafik Levey-Jennings. Untuk pemeriksaan yang punya bahan kontrol, validasi hasil pasien ditahan sampai QC hari ini diterima. Mengulang kontrol setelah ditolak wajib menyebut tindakan yang dilakukan. Bahan kontrol didaftarkan admin.

![QC harian](images/web-qc.png)

### 6. Validasi dan cetak hasil

Dokter Sp.PK memvalidasi hasil yang sudah diverifikasi. Bila ada yang perlu diulang, dokter bisa **mengembalikan** hasil ke analis dengan alasan. Setelah semua hasil divalidasi, order berstatus **Selesai**.

![Hasil divalidasi, order selesai](images/web-validasi.png)

Cetakan hasil berukuran A4, memakai kop dari **Pengaturan**, dan hanya memuat hasil yang sudah divalidasi. Bila sebagian hasil belum divalidasi, cetakan ditandai **Hasil sementara**. Nama dokter validator, nomor SIP, dan waktu validasi tercetak di bagian bawah.

Setiap cetakan memuat kode QR. Siapa pun yang memindainya (pasien, dokter di RS lain, asuransi) membuka halaman publik `/v/<kode>` yang menyatakan apakah lembar itu asli dan masih berlaku, beserta isi hasilnya dengan nama pasien disamarkan. Bila hasilnya kemudian dikoreksi, halaman itu menyatakan lembar tersebut sudah direvisi.

![Cetakan hasil A4 dengan kode QR keaslian](images/web-cetak-hasil.png)

![Halaman verifikasi dari kode QR](images/web-verifikasi-qr.png)

### Koreksi setelah validasi

Hanya dokter Sp.PK yang bisa mengoreksi hasil yang sudah divalidasi, dan alasannya wajib diisi. Nilai lama tersimpan di riwayat, hasil langsung berstatus divalidasi lagi atas nama dokter itu, dan cetakan berikutnya menandai baris tersebut "revisi ke-n". Bila nilai koreksi ternyata kritis, laporan nilai kritis harus diisi bersama koreksinya.

Setiap koreksi harus disampaikan ke dokter pengirim. Sampai dicatat tersampaikan, spanduk kuning muncul di atas layar dan koreksi itu ada di tab **Revisi belum disampaikan** menu Hasil. **Catat tersampaikan** menyimpan kepada siapa dan dengan cara apa koreksi disampaikan.

![Koreksi yang belum disampaikan ke pengirim](images/web-revisi.png)

### Penyimpanan dan pemusnahan sampel

Setelah diperiksa, tabung di-scan di menu **Penyimpanan** beserta lokasinya (misalnya "Kulkas 2 / Rak B"), supaya mudah dicari bila perlu diperiksa ulang. Saklar **Hanya yang sudah boleh dimusnahkan** menyaring tabung yang sudah lewat lama simpan (bawaan 7 hari, diatur di Pengaturan) dan order-nya sudah selesai. Scan tabung itu untuk mencatat pemusnahan. LIS menolak memusnahkan tabung sebelum waktunya.

![Penyimpanan sampel](images/web-penyimpanan.png)

### Pengaturan

Selain kop hasil dan ukuran label, menu **Pengaturan** punya bagian **Pengendalian**: pemisahan tugas, wajib QC, batas lapor nilai kritis, masa berlaku password, batas akun tidak aktif, dan lama simpan sampel. Arti dan nilai bawaannya ada di [dokumen 10](10-pengendalian-dan-sop.md#pengaturan-pengendalian).

## Pengujian

```bash
cd backend && uv run pytest -q                 # 278 tes API, aturan bisnis, dan interfacing alat (butuh database lis_test)
cd frontend && npx vitest run                  # tes unit frontend
cd frontend && npm run build && npx playwright test   # alur lengkap di Chrome
```

Uji ujung ke ujung mengosongkan database `lis_test`, mengisinya ulang, membuat akun `sampling1`, `analis1`, `analis2`, `drpk1`, dan `admin1` (password awal `awalan12345`, wajib diganti saat masuk), lalu menjalankan backend di port 8010 yang melayani `frontend/dist` beserta layanan alat (Sysmex di port 5110, Mindray di 5210). Skenarionya mencakup pemisahan tugas (analis1 ditolak memverifikasi hasilnya sendiri), validasi yang tertahan sampai QC diinput, kode QR dan halaman verifikasinya, koreksi dan pemberitahuan revisi, penyimpanan sampel, panel integritas audit log, serta hasil darah lengkap yang dikirim simulator Sysmex dan masuk tanpa diketik (termasuk barcode tak terdaftar yang muncul di **Perlu tindakan**). Skrip penyiapannya ([`backend/scripts/siapkan_e2e.py`](../backend/scripts/siapkan_e2e.py)) menolak berjalan bila nama database tidak berakhiran `_test`. Playwright memakai Google Chrome yang terpasang (`channel: 'chrome'`); ganti dengan variabel `E2E_BROWSER_CHANNEL` bila perlu.
