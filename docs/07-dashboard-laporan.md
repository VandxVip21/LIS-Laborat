# 7. Fitur dashboard & laporan

> **Status: rancangan.** Repo ini belum punya dashboard. Dokumen ini mendaftar fitur dashboard dan laporan yang bisa dibangun dari database `lis` saat ini, beserta sumber datanya. Setiap fitur punya query siap pakai di [`sql/dashboard-laporan.sql`](sql/dashboard-laporan.sql) dengan nomor yang sama (D1, D2, ...). Semua query sudah diuji ke skema `sql/00_lis_schema.sql` dengan user read-only.

## Pengguna dan kebutuhannya

| Pengguna (`roles.kode`) | Yang perlu dilihat | Halaman |
|---|---|---|
| Analis / ATLM (`ANALIS`) | Antrian kerja, hasil yang menunggu verifikasi, alat bermasalah, QC hari ini | Operasional, Alat, Mutu (QC) |
| Dokter Sp.PK (`DOKTER_PK`) | Hasil menunggu validasi, nilai kritis, tren QC | Operasional, Mutu |
| Kepala laboratorium | Indikator mutu, volume, beban kerja alat | Semua |
| Komite mutu (PMKP) | TAT, pelaporan nilai kritis, penolakan spesimen | Mutu |
| Manajemen / keuangan (`KASIR`, direksi) | Volume, pengirim, penjamin, pendapatan | Statistik |
| IT / admin (`ADMIN`) | Status alat, pesan gagal, mapping kurang, antrian integrasi | Alat, Integrasi |

## Susunan halaman

Mockup tab Operasional, diisi angka dari query di bawah pada database uji:

![Mockup dashboard laboratorium, tab Operasional](images/mockup-dashboard-operasional.png)

Sumber halaman: [`mockup/dashboard-operasional.html`](mockup/dashboard-operasional.html). Ini halaman statis untuk menyamakan gambaran, bukan aplikasi. Sketsa susunan umumnya:

```
┌───────────────────────────────────────────────────────────────────────────┐
│ Dashboard Laboratorium     [Hari ini ▾] [Semua unit ▾]        07:55 WIB ⟳  │
├──────────┬──────────┬──────────┬──────────┬──────────┬────────────────────┤
│ Order 48 │ CITO 6   │ Proses 12│ Menunggu │ Kritis   │ Alat: 2/2 aktif    │
│          │ 2 lewat  │          │ verif. 9 │ belum    │ 1 pesan gagal      │
│          │ target   │          │ valid. 4 │ lapor 1  │                    │
├──────────┴──────────┴──────────┴──────────┴──────────┴────────────────────┤
│ Operasional │ Mutu │ Alat & interfacing │ Statistik │ Integrasi           │
├───────────────────────────────────────────────────────────────────────────┤
│  (isi tab yang dipilih: tabel, grafik, daftar yang bisa diklik)            │
└───────────────────────────────────────────────────────────────────────────┘
```

Angka di sketsa hanya contoh. Baris kartu di atas selalu tampil dan diambil dari D1, D2, D3, D5b, dan D9. Filter periode dan unit berlaku untuk semua tab.

---

## A. Operasional

Untuk dipakai sepanjang shift. Muat ulang otomatis setiap 1 menit.

### D1. Ringkasan order per status
- **Menjawab:** berapa order hari ini, ada di tahap mana, berapa yang CITO.
- **Tampilan:** kartu angka, plus bar horizontal per status (ORDER → SELESAI, BATAL terpisah).
- **Sumber:** `lab_order.status`, `prioritas`, `tgl_order`.

### D2. Order CITO belum selesai
- **Menjawab:** pasien CITO mana yang menunggu paling lama?
- **Tampilan:** tabel diurutkan dari yang paling lama, baris berwarna merah bila `menit_berjalan` melewati `target_menit` (target TAT terpanjang di antara pemeriksaan yang dipesan).
- **Catatan:** waktu dihitung dari `tgl_order`, karena order CITO yang belum sampai di lab juga perlu terlihat.
- **Sumber:** `lab_order`, `pasien`, `unit`.
- **Catatan:** menampilkan nama pasien, jadi batasi untuk petugas lab.

Hasil query D1, D3, dan D5b pada database uji (sumber angka baris atas mockup):

![Hasil query D1, D3, D5b](images/dashboard-d1-d3-d5b.png)

### D3. Hasil menunggu verifikasi / validasi
- **Menjawab:** berapa parameter dan order yang menunggu analis (`DRAFT`) atau dokter Sp.PK (`VERIFIKASI`), berapa di antaranya kritis, dan sejak kapan.
- **Tampilan:** dua kartu (verifikasi, validasi), klik untuk membuka daftar di aplikasi web.
- **Sumber:** `hasil.status`, `flag`, `input_at`. Baris `DRAFT` diisi oleh service ini.

---

## B. Mutu

Untuk kepala lab dan komite mutu. Periode default: bulan berjalan.

### D4. Turnaround time (TAT) per pemeriksaan
- **Menjawab:** berapa persen pemeriksaan yang selesai sesuai target waktu?
- **Tampilan:** tabel per pemeriksaan dan prioritas: target, rata-rata, terlama, % memenuhi target. Grafik batang % memenuhi target per bulan.
- **Cara hitung:** dari spesimen pertama diterima lab (`spesimen.waktu_terima`) sampai parameter terakhir item itu divalidasi (`hasil.validated_at`). Target dari `lab_test.tat_menit`.
- **Catatan:** item yang belum semua parameternya tervalidasi tidak dihitung. Pemeriksaan tanpa `tat_menit` tampil tanpa persentase, jadi isi target untuk setiap pemeriksaan yang bisa dipesan.

### D4b. TAT per fase
- **Menjawab:** keterlambatan terjadi di mana: pengambilan/pengantaran sampel, pemeriksaan, atau verifikasi/validasi?
- **Tampilan:** stacked bar per prioritas (RUTIN, CITO): pra-analitik, analitik, pasca-analitik.
- **Cara hitung:** pra-analitik = `waktu_ambil` → `waktu_terima`; analitik = `waktu_terima` → hasil pertama masuk (`hasil.input_at`); pasca-analitik = hasil terakhir masuk → validasi terakhir.
- **Catatan:** `input_at` ditimpa saat alat mengirim ulang (run ulang), jadi fase analitik memakai waktu run terakhir.

### D5. Pelaporan nilai kritis
- **Menjawab:** apakah setiap hasil kritis (LL/HH) sudah dilaporkan ke DPJP/ruangan, seberapa cepat, dan apakah dibaca ulang (read back)?
- **Tampilan:**
  - D5b: kartu indikator: jumlah kritis, % dilaporkan ≤ 30 menit, % read back.
  - D5a: tabel nilai kritis; yang belum dilaporkan tampil paling atas dan berwarna merah.
- **Cara hitung:** dari hasil tersedia (`verified_at`, atau `input_at` bila belum diverifikasi) sampai laporan pertama di `nilai_kritis_lapor.waktu_lapor`.
- **Catatan:** Indikator Nasional Mutu (INM) rumah sakit memuat pelaporan hasil kritis laboratorium dengan batas 30 menit. Pastikan definisi titik awal waktunya sama dengan yang dipakai Komite Mutu RS, lalu ubah angka 30 di query bila perlu. Flag LL/HH dihitung otomatis oleh service dari `nilai_rujukan.kritis_min/kritis_max`, jadi batas kritis harus terisi.

### D6. Penolakan spesimen
- **Menjawab:** berapa persen spesimen ditolak, apa alasannya, dari unit mana?
- **Tampilan:** kartu % penolakan (D6a), Pareto alasan penolakan, dan tabel per unit dan jenis spesimen (D6b).
- **Sumber:** `spesimen.status='DITOLAK'`, `alasan_tolak`.
- **Catatan:** agar Pareto bermakna, aplikasi web sebaiknya memakai daftar alasan tetap (hemolisis, lipemik, volume kurang, label salah, bekuan, ...) dan bukan teks bebas.

### D7. Quality control (QC)
- **Menjawab:** apakah QC hari ini diterima, berapa pelanggaran Westgard, bagaimana presisi (CV) dan bias bulan ini?
- **Tampilan:**
  - D7a: tabel per alat × tes × level × lot dengan warna status, CV%, bias%, peringatan lot kedaluwarsa.
  - D7b: grafik Levey-Jennings per bahan kontrol (garis mean, ±2SD, ±3SD; titik ditolak berwarna merah, aturan Westgard sebagai label).
- **Sumber:** `qc_material`, `qc_hasil`.

### D8. Perubahan hasil (audit trail)
- **Menjawab:** berapa hasil yang berubah, berapa karena run ulang alat dan berapa karena koreksi manual, dan berapa yang diubah setelah diverifikasi?
- **Tampilan:** grafik garis harian, tabel rincian bila diklik.
- **Sumber:** `hasil_riwayat`. Run ulang dicatat oleh service ini dengan alasan `Hasil ulang dari alat ...`.
- **Catatan:** angka "diubah setelah verifikasi" sebaiknya mendekati nol dan perlu ditelusuri bila tidak.

---

## C. Alat & interfacing

Untuk analis dan IT. Data utamanya diisi oleh service ini.

### D9. Status alat
- **Menjawab:** apakah setiap alat masih mengirim data? Berapa pesan masuk, balasan query, gagal, dan barcode tidak dikenal hari ini?
- **Tampilan:** satu kartu per alat. Hijau = ada pesan dalam N menit terakhir, kuning = lama tidak ada pesan, abu-abu = `aktif=0`. Tampilkan protokol, koneksi, dan port.
- **Sumber:** `alat`, `instrument_message`.
- **Batasan:** service tidak mencatat status koneksi ke database. "Pesan terakhir" hanya perkiraan: alat yang tersambung tetapi sedang tidak ada sampel akan tampak diam. Lihat [usulan](#usulan-pengembangan-data).

![Hasil query D9 (format vertikal)](images/dashboard-d9-status-alat.png)

### D10. Pesan bermasalah
- **Menjawab:** pesan mana yang perlu ditindaklanjuti, dan kode alat mana yang belum dimapping?
- **Tampilan:**
  - D10a: daftar pesan `GAGAL`, `TIDAK_DIKENAL`, `BARU` yang macet lebih dari 5 menit, atau yang punya parameter dilewati. Tombol untuk melihat `payload` mentah.
  - D10b: tabel "kode belum dimapping" per alat, diurutkan dari yang paling sering muncul. Ini daftar kerja untuk mengisi `alat_test_map`.
- **Sumber:** `instrument_message.status_parse`, `error_msg`.
- **Catatan:** D10b membaca teks `error_msg`, yang dipotong pada 255 karakter.

![Hasil query D10a dan D10b](images/dashboard-d10-pesan-bermasalah.png)

### D11. Beban kerja per alat
- **Menjawab:** alat mana yang paling sibuk, berapa parameter dan order per hari?
- **Tampilan:** grafik batang bertumpuk per hari per alat.
- **Sumber:** `hasil` dengan `sumber='ALAT'`, `alat_id`, `input_at`.
- **Catatan:** hasil yang di-run ulang hanya terhitung sekali.

### D12. Proporsi hasil dari alat vs manual
- **Menjawab:** seberapa banyak hasil yang sudah otomatis dari alat, per kategori?
- **Tampilan:** bar 100% per kategori (ALAT / MANUAL / HITUNG).
- **Sumber:** `hasil.sumber`.
- **Kegunaan:** porsi MANUAL yang tinggi pada kategori yang punya alat bisa berarti mapping belum lengkap atau alat sering tidak tersambung.

---

## D. Statistik & manajemen

Periode default: bulan berjalan, dengan perbandingan bulan lalu.

### D13. Volume pemeriksaan
- **Menjawab:** pemeriksaan apa yang paling banyak, per kategori, berapa yang CITO?
- **Tampilan:** tabel peringkat dan grafik tren bulanan per kategori.
- **Sumber:** `lab_order_item` (status `AKTIF`), `lab_test`, `lab_kategori`. Panel dihitung satu pemeriksaan.

### D14. Pengirim dan penjamin
- **Menjawab:** order berasal dari unit dan dokter mana, dengan penjamin apa?
- **Tampilan:** tabel yang bisa dikelompokkan ulang (unit / tipe unit RAJAL-RANAP-IGD-MCU / dokter / penjamin), diagram lingkaran per penjamin.
- **Sumber:** `lab_order`, `unit`, `dokter`, `penjamin`.

### D15. Pendapatan
- **Menjawab:** berapa nilai pemeriksaan per hari dan per penjamin?
- **Tampilan:** grafik garis harian, tabel per penjamin.
- **Sumber:** `lab_order_item.harga` (harga saat order, bukan tarif master saat ini).
- **Catatan:** ini nilai pemeriksaan yang dipesan, belum tentu sudah dibayar. Angka keuangan resmi tetap dari SIMRS/kasir.

### D16. Sebaran flag per parameter
- **Menjawab:** berapa persen hasil tiap parameter yang abnormal atau kritis?
- **Tampilan:** tabel dengan bar kecil per flag.
- **Kegunaan:** lonjakan % abnormal pada satu parameter bisa menandakan masalah alat/reagen atau nilai rujukan yang keliru, bukan hanya pola penyakit.

![Hasil query D16](images/dashboard-d16-sebaran-flag.png)

---

## E. Integrasi

### D17. Antrian kirim ke SIMRS dan SATUSEHAT
- **Menjawab:** berapa data yang masih antri, terkirim, atau gagal; mana yang paling lama tertahan?
- **Tampilan:** kartu per tujuan (SIMRS, SATUSEHAT), tabel per resource (ServiceRequest, Specimen, Observation, DiagnosticReport). Status `GAGAL` ditampilkan paling atas.
- **Sumber:** `integrasi_outbox`.

---

## Laporan cetak & ekspor

Laporan periodik dibangun dari query yang sama, dengan periode diatur lewat `@dari` dan `@sampai`.

| Laporan | Periode | Isi (query) | Penerima |
|---|---|---|---|
| Rekap harian laboratorium | Harian | D1, D3, D13, D10a | Kepala lab |
| Indikator mutu laboratorium | Bulanan | D4, D4b, D5b, D6a, D6b | Komite mutu (PMKP) |
| Register nilai kritis | Bulanan | D5a | Komite mutu, kepala lab |
| Laporan QC & Levey-Jennings | Bulanan per alat | D7a, D7b | Kepala lab, penanggung jawab alat |
| Rekap kunjungan & pemeriksaan | Bulanan | D13, D14 | Manajemen |
| Rekap pendapatan laboratorium | Harian / bulanan | D15 | Keuangan |
| Laporan interfacing alat | Mingguan | D9, D10b, D11, D12 | IT, kepala lab |
| Audit perubahan hasil | Bulanan | D8 | Kepala lab, komite mutu |

Format ekspor yang disarankan: PDF untuk laporan resmi (dengan kop, periode, tanggal cetak, dan nama pencetak) dan Excel/CSV untuk diolah lebih lanjut. Catat setiap cetak/ekspor di `audit_log` (`aksi='CETAK_LAPORAN'`), terutama untuk laporan yang memuat nama pasien.

## Kesiapan data

Dashboard hanya seakurat data yang diisi. Fitur yang bisa diisi oleh service ini saja dan fitur yang bergantung pada aplikasi web LIS:

| Fitur | Data dari service ini | Data yang wajib diisi aplikasi web |
|---|---|---|
| D1, D2, D13, D14, D15 | – | Order (`lab_order`, `lab_order_item`) |
| D3 | `hasil` DRAFT | Verifikasi/validasi (`hasil.status`, `verified_*`, `validated_*`) |
| D4 | – | `spesimen.waktu_terima`, `hasil.validated_at` |
| D4b | `hasil.input_at` | `spesimen.waktu_ambil`, `waktu_terima`, `hasil.validated_at` |
| D5 | flag LL/HH | `nilai_kritis_lapor` setiap kali nilai kritis dilaporkan |
| D6 | – | `spesimen.status='DITOLAK'` dan `alasan_tolak` |
| D7 | – | `qc_material`, `qc_hasil` |
| D8 | run ulang | Koreksi manual juga harus menulis `hasil_riwayat` |
| D9, D10, D11, D12 | `instrument_message`, `hasil` | – |
| D16 | flag | Flag untuk hasil manual |
| D17 | – | `integrasi_outbox` |

## Catatan implementasi

- **Hanya baca.** Pakai user database `lis_dashboard` dengan hak `SELECT` saja. Jangan menjalankan dashboard di dalam proses service interfacing: query berat tidak boleh memperlambat penerimaan hasil dari alat.
- **Zona waktu** server database harus sama dengan jam lab, lihat [05-database.md](05-database.md#zona-waktu). Bila tidak, "hari ini" bergeser beberapa jam.
- **Indeks** tambahan untuk tabel besar ada di [05-database.md](05-database.md#indeks-yang-disarankan-untuk-dashboard).
- **Muat ulang:** halaman Operasional setiap 1 menit, Alat setiap 1–5 menit, tab lain cukup saat dibuka. Laporan bulanan bisa dihitung malam hari dan disimpan.
- **Data pasien:** D2 dan D5a menampilkan nama pasien. Batasi aksesnya untuk petugas lab dan jangan sertakan di laporan manajemen.
- **Panel:** D13 menghitung panel sebagai satu pemeriksaan (sesuai tarif). Untuk jumlah parameter, hitung dari tabel `hasil`.

## Usulan pengembangan data

Beberapa pertanyaan belum bisa dijawab dari data yang ada sekarang:

| Kebutuhan | Kendala sekarang | Usulan |
|---|---|---|
| Status koneksi alat yang sebenarnya (tersambung/terputus) | Service hanya mencatat pesan, bukan koneksi | Service menulis ke tabel baru `alat_status (alat_id, tersambung, sejak, terakhir_aktif)` saat sesi dibuka/ditutup, atau menyediakan endpoint HTTP `/health` |
| Waktu hasil selesai di alat | `completedAt` dari record R/OBX dibaca parser tetapi tidak disimpan | Tambah kolom `hasil.waktu_alat` agar TAT analitik tidak bergantung pada waktu pesan sampai ke LIS |
| Riwayat run ulang lengkap | `hasil.input_at` ditimpa, riwayat hanya mencatat nilai yang berubah | Catat juga run ulang dengan nilai sama, atau simpan `instrument_message.id` di `hasil` |
| Kode belum dimapping tanpa mengurai teks | Tercatat di `error_msg` bebas, dipotong 255 karakter | Tabel `instrument_message_skip (message_id, kode_alat, alasan)` |
| QC dari alat secara otomatis | Hasil QC yang dikirim alat diperlakukan seperti sampel (barcode tidak dikenal) | Kenali barcode/ID kontrol dan tulis ke `qc_hasil` |
