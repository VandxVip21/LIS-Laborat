# Rancangan Bagian 1: Inti LIS (backend + frontend)

Tanggal: 12 Desember 2026
Status: draf, menunggu persetujuan

## 1. Maksud dan alasan

Pemilik proyek ingin LIS lengkap: aplikasi web yang dipakai petugas laboratorium rumah sakit dari pasien datang sampai hasil dicetak. Repo saat ini baru berisi service interfacing alat (Node.js + MySQL). Skema database `sql/00_lis_schema.sql` sudah memodelkan seluruh alur kerja lab, tetapi belum ada aplikasi yang memakainya.

Keputusan pemilik proyek:

- Stack: backend dan middleware Python, frontend Vue.js, database PostgreSQL.
- Identifikasi sampel dengan barcode/RFID.
- Standar integrasi: ASTM (alat), HL7 (SIMRS), FHIR (SATUSEHAT), LOINC dan SNOMED CT (kode).
- **Untuk saat ini order diketik petugas lab di LIS**, bukan ditarik dari SIMRS.
- Pendekatan teknis **A**: FastAPI + SQLAlchemy, frontend Vue 3 (Vite) sebagai aplikasi terpisah.

Asumsi (belum dikonfirmasi, tidak mengubah bagian 1): aplikasi ditujukan untuk dipakai di lab RS sungguhan, sehingga jejak audit, pelaporan nilai kritis, dan validasi dua tingkat (analis, lalu dokter Sp.PK) diperlakukan sebagai syarat akreditasi, bukan fitur tambahan.

## 2. Pembagian proyek

LIS dibangun dalam lima bagian berurutan. Dokumen ini hanya mencakup bagian 1.

| Bagian | Isi | Catatan |
|---|---|---|
| **1. Inti LIS** | Login & peran, master data, registrasi & order, sampling & label barcode, penerimaan spesimen, input hasil, verifikasi analis, validasi dokter, nilai kritis, cetak hasil | dokumen ini |
| 2. Middleware alat (Python) | Port service Node.js ke Python, menulis ke PostgreSQL yang sama | 11 uji E2E/protokol yang ada jadi patokan perilaku |
| 3. Dashboard & QC | D1–D17 dari `docs/07-dashboard-laporan.md`, input QC + Westgard | |
| 4. Bridging SIMRS (HL7) | Terima order / kirim hasil ke SIMRS | |
| 5. SATUSEHAT (FHIR) | ServiceRequest, Specimen, Observation, DiagnosticReport via `integrasi_outbox` | butuh kode LOINC/SNOMED dari bagian 1 |

Akibat urutan ini: selama bagian 1, service Node.js lama tetap menulis ke MySQL, bukan ke PostgreSQL baru. Hasil dari alat baru muncul di aplikasi setelah bagian 2. Di bagian 1 semua hasil diinput manual (dan uji otomatis mengisi hasil `sumber='ALAT'` langsung ke database untuk mensimulasikan alat).

## 3. Tujuan, bukan tujuan, dan anti-tujuan

**Tujuan bagian 1**

1. Petugas bisa menjalankan satu order dari awal sampai akhir di aplikasi: daftar pasien → buat order → cetak label → ambil sampel → terima sampel di lab → input hasil → verifikasi analis → lapor nilai kritis → validasi dokter → cetak hasil.
2. Admin bisa mengelola semua master data yang dibutuhkan alur itu dan oleh middleware bagian 2 (termasuk alat dan mapping kode alat).
3. Setiap perubahan hasil setelah diisi tercatat (siapa, kapan, nilai lama/baru, alasan). Setiap login, cetak, batal, dan perubahan master tercatat di `audit_log`.
4. Skema PostgreSQL menjadi satu-satunya sumber kebenaran, dikelola migrasi, dan siap dipakai bagian 2–5 tanpa diubah strukturnya.

**Bukan tujuan bagian 1** (dikerjakan di bagian lain atau nanti)

- Menerima hasil dari alat (bagian 2), dashboard dan QC (bagian 3), SIMRS (bagian 4), SATUSEHAT (bagian 5).
- Pembayaran/kasir. Peran KASIR ada, tarif disimpan sebagai snapshot di `lab_order_item.harga`, total ditampilkan di order. Status bayar dan kuitansi tidak dibuat.
- Mikrobiologi (kultur, antibiogram).
- Deployment produksi (server, HTTPS, backup). Bagian 1 hanya menyediakan cara menjalankan untuk pengembangan dan uji.
- RFID sebagai perangkat terpisah. Pembaca barcode dan RFID yang dipakai bekerja sebagai keyboard (HID), jadi keduanya masuk lewat kolom input yang sama.

**Anti-tujuan** (gagal walau "jalan")

- Hasil bisa keluar ke pasien/dokter tanpa validasi dokter Sp.PK.
- Nilai hasil bisa berubah tanpa jejak di `hasil_riwayat`.
- Nilai kritis (flag LL/HH) bisa lolos verifikasi tanpa catatan pelaporan.
- Label tabung tertukar karena barcode tidak unik atau bisa dipakai ulang.
- Hak akses hanya disembunyikan di tampilan tetapi tidak ditegakkan di backend.

## 4. Pendekatan

Dipertimbangkan dua cara di dalam stack Python + Vue + PostgreSQL:

| | A. FastAPI + SQLAlchemy + Vue 3 SPA | B. Django + DRF + Vue 3 |
|---|---|---|
| Kelebihan | Model data dan lapisan database dipakai bersama oleh middleware bagian 2 (asyncio TCP/serial); OpenAPI otomatis untuk bridging SIMRS/FHIR | Login, izin, migrasi, panel admin master data sudah jadi; bagian 1 lebih cepat |
| Kekurangan | Login, RBAC, dan semua layar master dibuat sendiri | Panel admin berbeda gaya dari layar petugas; middleware tidak cocok dengan pola Django |

**Dipilih: A** (keputusan pemilik proyek), karena bagian 2, 4, dan 5 semuanya berbasis API dan koneksi, dan dengan A semuanya memakai satu fondasi.

## 5. Rancangan

### 5.1 Struktur repo

Keputusan builder (usulan): aplikasi baru tinggal di repo ini, berdampingan dengan service Node.js lama sampai bagian 2 menggantikannya.

```
lis-interface/
  backend/            FastAPI, paket Python `lis`
    lis/
      api/            router per modul
      models/         SQLAlchemy 2.x (dipakai juga oleh middleware bagian 2)
      services/       logika domain: penomoran, flag, rumus, alur status
      core/           config, db session, keamanan, audit
    migrations/       Alembic
    tests/
  frontend/           Vue 3 + Vite + TypeScript
  src/, test/, tools/ service Node.js lama (tidak diubah di bagian 1)
  docker-compose.dev.yml   PostgreSQL untuk pengembangan
```

Python dikelola dengan `uv`. Versi minimal Python 3.12.

### 5.2 Database PostgreSQL

Port skema MySQL apa adanya ke model SQLAlchemy + migrasi Alembic, dengan penyesuaian:

- `ENUM` MySQL → `VARCHAR` + `CHECK` (lebih mudah diubah lewat migrasi daripada tipe enum PostgreSQL).
- `DATETIME` → `TIMESTAMPTZ`. Disimpan UTC, ditampilkan WIB (`Asia/Jakarta`). Ini juga menghapus masalah zona waktu yang ditemukan di MySQL.
- `TINYINT(1)` → `BOOLEAN`, `JSON` → `JSONB`, `MEDIUMTEXT` → `TEXT`, `UNSIGNED` dihapus.
- `ON UPDATE CURRENT_TIMESTAMP` diganti pengisian oleh aplikasi.
- Indeks yang diusulkan di `docs/05-database.md` ikut dibuat.

Tambahan:

| Tabel/kolom | Untuk |
|---|---|
| `spesimen_tipe.snomed_code` | Kode SNOMED CT tipe spesimen (wajib untuk Specimen di SATUSEHAT). `lab_test.loinc_code` sudah ada. |
| `nomor_urut (jenis, tanggal, terakhir)` | Penomoran harian tanpa tabrakan (`SELECT ... FOR UPDATE`) untuk no_lab, no_order, dan no_rm pasien luar |
| `sesi (token_hash, user_id, dibuat, kedaluwarsa, ip, user_agent)` | Sesi login di sisi server |
| `pengaturan (kunci, nilai)` | Kop hasil (nama RS, alamat, telepon, logo), nama penanggung jawab lab, ukuran label |
| `users.terakhir_login`, `users.wajib_ganti_password` | Keamanan akun |
| `lab_order.dibatalkan_oleh`, `alasan_batal` | Pembatalan order tercatat |
| `hasil.revisi` (int, default 0) | Penanda hasil yang dikoreksi setelah validasi; cetakan menampilkan "Revisi ke-n" |

Data awal: roles, kategori, spesimen_tipe, dan contoh pemeriksaan dari `00_lis_schema.sql`. Data contoh `02_data_contoh.sql` jadi seed terpisah khusus pengembangan/uji.

### 5.3 Peran dan hak akses

Ditegakkan di backend (dependency FastAPI per endpoint). Frontend hanya menyesuaikan menu.

| Aksi | ADMIN | SAMPLING | ANALIS | DOKTER_PK | KASIR |
|---|---|---|---|---|---|
| Kelola user & master data | ✓ | | | | |
| Daftar pasien, buat order | ✓ | ✓ | ✓ | | ✓ |
| Batalkan order (belum ada hasil) | ✓ | ✓ | | | |
| Cetak label, catat sampel diambil | ✓ | ✓ | ✓ | | |
| Terima/tolak sampel di lab | ✓ | | ✓ | | |
| Input & ubah hasil (belum validasi) | | | ✓ | ✓ | |
| Verifikasi hasil, lapor nilai kritis | | | ✓ | ✓ | |
| Validasi hasil, koreksi setelah validasi | | | | ✓ | |
| Lihat & cetak hasil tervalidasi | ✓ | ✓ | ✓ | ✓ | ✓ |

ADMIN sengaja tidak bisa menginput/memvalidasi hasil (pemisahan tugas).

### 5.4 Alur dan status

```
Order:    ORDER → SAMPLING → DITERIMA → PROSES → VERIFIKASI → SELESAI
                                                     (BATAL dari ORDER/SAMPLING/DITERIMA)
          Nilai VALIDASI pada enum order tidak dipakai: order langsung SELESAI saat hasil terakhir divalidasi.
Spesimen: MENUNGGU → DIAMBIL → DITERIMA | DITOLAK
Hasil:    KOSONG → DRAFT → VERIFIKASI → VALIDASI
```

Aturan:

1. **Buat order** (satu transaksi):
   - Pasien dicari dulu (no_rm, NIK, nama + tgl lahir). Kalau belum ada, didaftarkan. No_rm diketik dari RM rumah sakit. Untuk pasien rujukan luar/MCU tanpa RM, sistem memberi nomor `L` + urut (mis. `L2612120001`).
   - Petugas memilih pemeriksaan (panel atau satuan), dokter pengirim, unit, penjamin, prioritas RUTIN/CITO, diagnosa klinis, sumber (`MANUAL`, `MCU`, `RUJUKAN_LUAR`).
   - `no_lab` = `YYMMDD` + 4 digit urut harian (format yang dipakai data contoh, mis. `2612120001`). `no_order` = `ORD` + no_lab (kolom wajib unik; nanti diisi nomor SIMRS di bagian 4).
   - `lab_order_item` dibuat per pemeriksaan yang dipesan, `harga` = tarif saat itu.
   - `spesimen` dibuat satu per tipe spesimen yang dibutuhkan (panel memakai tipe spesimen panelnya; parameter tanpa tipe mewarisi tipe panel). Barcode = `no_lab-NN` (01, 02, ...), unik selamanya.
   - Baris `hasil` berstatus KOSONG dibuat per parameter (panel dipecah ke anggotanya, termasuk parameter HITUNG). Middleware bagian 2 mengisi baris ini.
   - Pemeriksaan yang sama tidak boleh dipesan dua kali dalam satu order (termasuk parameter yang sudah ada lewat panel).
2. **Sampling**: daftar kerja order berstatus ORDER/SAMPLING, CITO di atas. Cetak label per tabung. Scan barcode atau klik → spesimen DIAMBIL (waktu + petugas). Order → SAMPLING saat tabung pertama diambil.
3. **Penerimaan lab**: scan barcode → DITERIMA atau DITOLAK + alasan (hemolisis, lipemik, volume kurang, label salah, lainnya). Tabung ditolak → sistem membuat spesimen pengganti (barcode urut berikutnya, MENUNGGU) dan order kembali ke daftar sampling. Order → DITERIMA saat semua tabung aktif diterima.
4. **Input hasil** (ANALIS):
   - Satu layar per order: parameter berurut `urutan_cetak`, nilai rujukan sesuai jenis kelamin dan umur pasien (umur dihitung dalam hari pada `tgl_order`), hasil sebelumnya pasien yang sama untuk parameter itu (delta check, ditampilkan saja).
   - Tipe NUMERIK: nilai dan flag dihitung server (logika `src/services/flag.js` diport apa adanya: batas kritis dulu, lalu batas normal; `<0.1` dan koma desimal diterima). Tipe PILIHAN: dropdown dari `pilihan_hasil`. Tipe TEKS: bebas. Tipe HITUNG: dihitung otomatis dari `rumus` yang merujuk kode pemeriksaan lain (mis. `CHOL - HDL - TG/5`) dengan evaluator ekspresi aman (hanya angka, kode, `+ - * / ( )`), dihitung ulang setiap kali komponennya berubah.
   - Simpan → DRAFT. Order → PROSES saat hasil pertama terisi.
   - Mengubah nilai yang sudah terisi wajib menulis `hasil_riwayat`. Alasan wajib bila hasil sudah DRAFT oleh orang lain atau berasal dari alat.
   - Layar mendukung keyboard penuh: Enter pindah ke parameter berikutnya.
5. **Verifikasi** (ANALIS/DOKTER_PK): per order atau per parameter. Hasil DRAFT → VERIFIKASI. Hasil dengan flag LL/HH **tidak bisa diverifikasi** sebelum ada `nilai_kritis_lapor` (dilaporkan ke siapa, via apa, read-back ya/tidak, waktu). Order → VERIFIKASI saat semua hasil aktif terverifikasi.
6. **Validasi** (DOKTER_PK): hasil VERIFIKASI → VALIDASI. Order → SELESAI + `tgl_selesai` saat semua hasil aktif tervalidasi. Dokter bisa mengembalikan hasil ke DRAFT dengan alasan (sebelum validasi).
7. **Koreksi setelah validasi** (DOKTER_PK saja): nilai diubah dengan alasan wajib → `hasil_riwayat`, `hasil.revisi + 1`, hasil langsung kembali VALIDASI oleh dokter itu. Order tetap SELESAI. Cetakan berikutnya menandai "Revisi".
8. **Batal order**: hanya bila belum ada hasil berstatus selain KOSONG. Alasan wajib, tercatat di `audit_log`. Item satuan bisa dibatalkan (`lab_order_item.status='BATAL'`) dengan aturan yang sama; baris hasilnya dihapus.

"Hasil aktif" = hasil dari item yang tidak BATAL.

### 5.5 Cetak

- **Label tabung**: halaman cetak browser berukuran label (default 50 × 25 mm, diatur di `pengaturan`), Code 128 dibuat di frontend (JsBarcode). Isi: barcode, no_lab, nama pasien (dipotong), no_rm, tgl lahir, tipe spesimen/warna tabung, CITO bila ada. Printer label dipakai lewat dialog cetak browser.
- **Hasil lab**: halaman cetak A4 di browser (petugas bisa "Simpan sebagai PDF"). Kop dari `pengaturan`, data pasien dan order, hasil per kategori berurut `urutan_cetak`, flag ditandai huruf (L/H/LL/HH) dan cetak tebal, nilai rujukan, satuan, metode, catatan, nama dokter validator + no SIP, waktu validasi. Hanya hasil VALIDASI yang tampil. Bila sebagian belum tervalidasi, cetakan diberi tanda "Hasil sementara" dan memuat hanya yang sudah tervalidasi. Setiap cetak masuk `audit_log`.
- PDF di server (untuk kirim WA/email/SATUSEHAT) bukan bagian 1.

### 5.6 Backend

- FastAPI, SQLAlchemy 2.x (async, driver `asyncpg`), Alembic, Pydantic v2.
- API REST di `/api/v1/...`, satu router per modul: `auth`, `users`, `master/*`, `pasien`, `order`, `spesimen`, `hasil`, `cetak`, `audit`.
- Login dengan username + password (hash argon2). Sesi disimpan di tabel `sesi`, token dikirim sebagai cookie `HttpOnly`, `Secure` (di produksi), `SameSite=Strict`. Request yang mengubah data wajib membawa header `X-Requested-With` (pertahanan CSRF tambahan). Sesi kedaluwarsa setelah 8 jam tidak aktif. Login gagal 5× berturut-turut → akun dikunci 15 menit.
- Admin pertama dibuat lewat perintah CLI (`uv run lis buat-admin`), dengan password yang wajib diganti saat login pertama.
- Semua aturan status di 5.4 ada di lapisan `services/`, bukan di router, dan dijalankan dalam satu transaksi dengan penguncian baris (`FOR UPDATE`) pada order/hasil yang diubah.
- Audit: helper `catat_audit(aksi, tabel, ref_id, detail)` dipanggil dari service. Detail tidak memuat isi hasil atau data pribadi pasien selain id.
- Konfigurasi dari environment (`.env`): `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS`, `TZ_TAMPILAN`.

### 5.7 Frontend

- Vue 3 + Vite + TypeScript, Vue Router, Pinia, Naive UI (MIT; PrimeVue 5 kini berlisensi komersial). Bahasa antarmuka Indonesia, tanggal `dd-mm-yyyy`, jam WIB.
- Halaman:
  - **Masuk**, ganti password
  - **Registrasi**: cari/daftar pasien, buat order
  - **Daftar order**: filter tanggal/status/prioritas/unit, cari no_lab/nama/no_rm
  - **Sampling**: daftar kerja + cetak label + scan ambil
  - **Penerimaan**: kolom scan selalu fokus, hasil scan tampil besar (diterima/ditolak)
  - **Hasil**: daftar kerja per status (perlu diisi, perlu verifikasi, perlu validasi), layar input per order
  - **Cetak hasil**
  - **Master**: pasien, dokter, unit, penjamin, kategori, tipe spesimen, pemeriksaan (+ anggota panel, nilai rujukan, kode LOINC), alat (+ mapping kode), user, pengaturan
  - **Audit log** (ADMIN)
- Kolom scan menerima input pembaca barcode/RFID (keyboard + Enter). Barcode yang tidak dikenal memberi pesan jelas, bukan layar kosong.
- Daftar kerja diperbarui otomatis tiap 30 detik (polling). WebSocket bukan bagian 1.
- Saat pengembangan, Vite mem-proxy `/api` ke backend. Saat produksi, hasil build Vue dilayani sebagai file statis (oleh FastAPI atau web server), satu origin.

### 5.8 Pengujian

- Backend: pytest + httpx terhadap database PostgreSQL uji (container Docker sendiri, port 5434, tidak menyentuh container `simrs-postgres-1` milik pemilik proyek). Diuji: setiap aturan 5.4 (termasuk yang menolak), hak akses per peran per endpoint, penomoran bersamaan (dua order dibuat serentak tidak dapat no_lab sama), flag (kasus uji dari `flag.js`), evaluator rumus (termasuk input berbahaya ditolak).
- Frontend: Vitest untuk logika (format, validasi form). Playwright untuk satu skenario ujung ke ujung: login tiap peran → order Darah Lengkap + GDS → label → ambil → terima → input (termasuk PLT 18 kritis) → lapor kritis → verifikasi → validasi → cetak.
- Kriteria selesai bagian 1: semua uji lulus, skenario ujung ke ujung berjalan di browser dan di-screenshot, dokumentasi `docs/` diperbarui (instalasi aplikasi web, peran, alur).

## 6. Yang diserahkan ke builder

- Nama tabel/kolom tambahan dan nama endpoint persisnya.
- Tata letak dan gaya visual layar (selama padat, cepat dipakai keyboard, dan flag kritis tidak hanya dibedakan warna).
- Struktur folder di dalam `backend/lis` dan `frontend/src`.
- Pilihan pustaka kecil (mis. evaluator ekspresi, format tanggal).

## 7. Keputusan yang dibuat builder (bukan oleh pemilik proyek), mohon dicek

1. Aplikasi baru di repo yang sama (`backend/`, `frontend/`).
2. No_rm diketik dari RM rumah sakit; pasien luar dapat nomor `L…` otomatis.
3. Nilai kritis wajib dilaporkan sebelum hasil bisa diverifikasi.
4. ADMIN tidak bisa input/validasi hasil.
5. Cetak hasil dan label lewat browser, bukan PDF server.
6. Kasir/pembayaran, mikrobiologi, dan deployment produksi di luar bagian 1.
7. Sesi cookie di server, bukan JWT.
8. Tidak ada syarat bayar sebelum sampling. Kalau pasien umum harus membayar dulu, aturan itu masuk bersama modul kasir.
9. Satu lab, satu lokasi (tidak ada multi-cabang).
10. Tidak ada data lama yang dipindahkan dari MySQL. Database PostgreSQL dimulai kosong (master data + seed).
