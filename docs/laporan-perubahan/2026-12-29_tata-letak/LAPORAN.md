# Tata letak: notifikasi, form, dan tabel (audit QA 27-12-2026)

Tanggal: 29-12-2026 · Branch: `fix/tata-letak`, bertumpuk di atas `feature/dokter-no-wa`

Commit per tahap (hash final lihat di PR/riwayat main setelah merge):

- `fix/tata-letak`: fix(tata-letak): jalur notifikasi satu baris, tanda gulir menu, label .sr tidak melebarkan halaman (Tahap A)
- `fix/tata-letak`: fix(tata-letak): dialog master berkaki tetap, pola tabel bersama untuk master dan pengguna (Tahap B)
- `fix/tata-letak`: fix(tata-letak): QC harian tidak melebar, label Westgard utuh, ringkasan inventory 5 tertunda terbaru (Tahap C)
- `fix/tata-letak`: fix(tata-letak): log suhu, jam nilai kritis, perintah alat, filter dan tab satu baris (Tahap D)

## Ringkasan

Kedua belas temuan audit tata letak 27-12-2026 (T-01 s.d. T-12) sudah diperbaiki, dalam empat commit sesuai tahap.
Perubahannya hanya di frontend: tidak ada perubahan backend, API, atau pustaka. Setiap temuan punya test e2e yang
gagal di kode lama dan lulus sesudahnya, di 1024x768 dan 1440x900, serta foto sebelum dan sesudah di kedua ukuran
itu.

Yang paling terasa bagi pengguna:

- Notifikasi global jadi satu baris chip, tidak lagi menumpuk 2–3 baris di atas judul halaman (T-01).
- Menu yang masih bisa digulir diberi tanda di layar setinggi 768 px (T-02).
- Dialog form master punya kaki tetap: judul, pesan galat, dan tombol Simpan selalu terlihat (T-04).
- Tabel master, inventory, dan pengguna tidak lagi memotong nama atau memecah kata; di 1024 px kolom pertama dan
  tombol Ubah tetap terlihat saat tabel digulir (T-05, T-06).
- Halaman QC harian dan Ringkasan inventory tidak lagi melebar di 1024 px (T-07, T-08).

## Status

| ID | Tingkat | Temuan | Status | Tahap |
|---|---|---|---|---|
| T-01 | Tinggi | Banner notifikasi bertumpuk 2–3 baris dan mengulang isi halaman | Selesai | A |
| T-02 | Tinggi | Menu berlencana terpotong di layar 768 px tanpa tanda | Selesai | A |
| T-03 | Sedang | Nilai kritis dan Hasil › Perlu validasi melebar melewati layar | Selesai | A |
| T-04 | Sedang | Dialog form panjang lebih tinggi dari layar, Simpan di luar layar | Selesai (dialog Pengguna tidak diubah, lihat Keputusan) | B |
| T-05 | Sedang | Tabel master memotong Nama, kolom pendek terlalu lebar | Selesai | B |
| T-06 | Sedang | Tabel Pengguna memecah kata ("Userna me") | Selesai | B |
| T-07 | Sedang | QC harian melebar; label aturan Westgard terpotong | Selesai | C |
| T-08 | Sedang | Ringkasan inventory: tabel ED keluar panel; pemakaian tertunda tanpa batas | Selesai | C |
| T-09 | Rendah | Log suhu: tabel keluar panel, nama lokasi terlipat | Selesai | D |
| T-10 | Rendah | Nilai kritis: "+5 menit" dan "masih berjalan" terlipat | Selesai | D |
| T-11 | Rendah | Alat lab: perintah `lis alat jalankan` terbelah | Selesai | D |
| T-12 | Rendah | Filter Daftar order dan tab Master data turun baris di 1024 px | Selesai | D |

**Status: siap PR, urutan merge: kritis-wa → koneksi-alat → dashboard-baru → dokter-no-wa → tata-letak**
(`feature/kritis-wa` → `feature/koneksi-alat` → `feature/dashboard-baru` → `feature/dokter-no-wa` →
`fix/tata-letak`). Branch ini sudah bertumpuk di atas `feature/dokter-no-wa`, jadi tabel Pengguna di sini sudah
memuat kolom No. WhatsApp dari branch itu (lihat T-06).

## Rincian per temuan

Semua foto diambil dari server mock dengan data fiktif. Foto "sebelum" diambil dari kode lama yang dijalankan
terpisah (`git archive` dari commit sebelum tahap itu), jadi kedua foto memakai data dan langkah yang sama.

### T-01 Notifikasi global (Tahap A)

- Satu jalur chip (`src/layouts/JalurNotifikasi.vue`) untuk semua sumber: peringatan `/hasil/peringatan` dan chip
  nilai kritis dari `AlarmProvider`. Berlaku dengan dan tanpa flag fitur baru.
- Chip berteks ringkas. Kalimat lengkap lama tetap ada di label pembaca layar, `title`, dan daftar "+N lainnya"
  (Escape menutup daftar, fokus kembali ke tombolnya). Chip bernada kritis tampil lebih dulu.
- Chip tidak tampil di halaman tujuannya sendiri (layanan dan pesan alat di Alat lab; kritis terlambat di Nilai
  kritis, atau di Hasil tahap isi bila flag mati).
- "Nanti" pada banner aktivasi suara menjadi chip "Suara alarm belum aktif".

| Foto | 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|---|
| Daftar order, peringatan ramai | <img src="screenshot/T-01-notifikasi-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-01-notifikasi-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-01-notifikasi-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-01-notifikasi-1440-sesudah.jpg" width="200"> |
| Daftar order, flag mati | <img src="screenshot/T-01-notifikasi-tanpa-flag-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-01-notifikasi-tanpa-flag-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-01-notifikasi-tanpa-flag-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-01-notifikasi-tanpa-flag-1440-sesudah.jpg" width="200"> |
| Alat lab, layanan mati | <img src="screenshot/T-01-alat-lab-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-01-alat-lab-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-01-alat-lab-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-01-alat-lab-1440-sesudah.jpg" width="200"> |

### T-02 Menu di layar 768 px (Tahap A)

Menu dipadatkan di layar setinggi 800 px ke bawah. Selama menu masih bisa digulir, ada gradasi dan chevron di bawah
menu. `scroll-padding` membuat butir yang difokus dengan Tab tidak tertutup tanda itu.

| 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|
| <img src="screenshot/T-02-menu-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-02-menu-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-02-menu-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-02-menu-1440-sesudah.jpg" width="200"> |

### T-03 Halaman melebar karena label pembaca layar (Tahap A)

Label `.sr` (posisi absolut) di kepala tabel yang bergulir ikut melebarkan seluruh dokumen. Perbaikannya
`position: relative` pada wadah gulir di `CriticalList.vue` dan `PendingValidationList.vue`. Foto diambil setelah
halaman digulir mendatar sejauh mungkin: sebelum perbaikan seluruh halaman bergeser, sesudahnya tidak.

| Foto | 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|---|
| Nilai kritis | <img src="screenshot/T-03-nilai-kritis-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-03-nilai-kritis-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-03-nilai-kritis-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-03-nilai-kritis-1440-sesudah.jpg" width="200"> |
| Hasil › Perlu validasi | <img src="screenshot/T-03-perlu-validasi-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-03-perlu-validasi-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-03-perlu-validasi-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-03-perlu-validasi-1440-sesudah.jpg" width="200"> |

### T-04 Dialog form master (Tahap B)

- Tinggi dialog paling banyak tinggi layar dikurangi 4rem. Hanya isinya yang digulir; judul dan kaki tetap.
- Kaki berisi pesan galat simpan (`role="alert"`) atau catatan "Simpan dulu", lalu Tutup dan Simpan. Simpan
  tersambung ke form lewat atribut `form`, jadi Enter di isian tetap menyimpan.
- Di tab Nilai rujukan, Anggota panel, dan Mapping kode, kaki hanya berisi Tutup karena tab itu punya tombol simpan
  sendiri.
- Berkas: `src/views/master/MasterTabel.vue` (dipakai Master data dan Inventory › Pengaturan).

| Foto | 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|---|
| Tambah pemeriksaan | <img src="screenshot/T-04-dialog-pemeriksaan-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-04-dialog-pemeriksaan-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-04-dialog-pemeriksaan-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-04-dialog-pemeriksaan-1440-sesudah.jpg" width="200"> |
| Simpan ditolak (galat) | <img src="screenshot/T-04-galat-pemeriksaan-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-04-galat-pemeriksaan-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-04-galat-pemeriksaan-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-04-galat-pemeriksaan-1440-sesudah.jpg" width="200"> |
| Tambah barang inventory | <img src="screenshot/T-04-dialog-barang-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-04-dialog-barang-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-04-dialog-barang-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-04-dialog-barang-1440-sesudah.jpg" width="200"> |

### T-05 dan T-06 Tabel master, inventory, dan pengguna (Tahap B)

- Pola bersama: `src/lib/tabel.ts` (konstanta lebar kolom dan `lebarGulir` untuk `scroll-x`) dan kelas
  `.tabel-data` di `src/styles/tokens.css` (kata hanya dilipat di spasi, tidak dipatah di tengah).
- Tabel master tanpa elipsis. Kolom pendek (kode, ya/tidak, angka, tanggal) berlebar tetap; kolom isi panjang
  (Nama) mengambil sisa lebar.
- Bila tabel lebih lebar dari wadahnya (1024 px), tabel bergulir di dalam wadah. Kolom pertama tetap di kiri dan
  kolom aksi tetap di kanan, jadi tombol Ubah tidak pernah tersembunyi.
- Pengguna: username, No. SIP, No. WhatsApp, dan waktu login tidak dilipat; kolom aksi selebar tombolnya. Kolom
  No. WhatsApp (dari `feature/dokter-no-wa`) selebar 150 px, jadi lebar gulir tabel 1150 px. Foto T-06 di bawah
  diambil sebelum kolom itu ada.
- Berkas: `MasterTabel.vue`, `entitas.ts`, `inventory/MasterInv.vue`, `master/UserView.vue`.

| Foto | 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|---|
| Master pemeriksaan | <img src="screenshot/T-05-master-pemeriksaan-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-05-master-pemeriksaan-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-05-master-pemeriksaan-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-05-master-pemeriksaan-1440-sesudah.jpg" width="200"> |
| Master alat | <img src="screenshot/T-05-master-alat-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-05-master-alat-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-05-master-alat-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-05-master-alat-1440-sesudah.jpg" width="200"> |
| Barang inventory | <img src="screenshot/T-05-barang-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-05-barang-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-05-barang-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-05-barang-1440-sesudah.jpg" width="200"> |
| Pengguna (satu akun terkunci) | <img src="screenshot/T-06-pengguna-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-06-pengguna-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-06-pengguna-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-06-pengguna-1440-sesudah.jpg" width="200"> |

### T-07 QC harian (Tahap C)

- Kolom kanan memakai `minmax(0, 1fr)`, dan tabel riwayat bergulir di wadahnya sendiri.
- Di bawah 1100 px panel ditumpuk, dan daftar bahan kontrol menjadi kisi. Dengan dua kolom di 1024 px, panel
  kanan hanya sekitar 420 px: tombol "Hasil pasien" (tindak lanjut QC ditolak) tersembunyi di balik gulir, dan nama
  analis terlipat kata per kata.
- Waktu dan status riwayat tidak dilipat; kolom Oleh minimal 9rem.
- Grafik Levey-Jennings: label aturan (mis. "1-3s") dipindah ke sisi lain titik bila akan keluar SVG atau menimpa
  tanggal sumbu-x. Geometri grafik tidak berubah.
- Berkas: `src/views/QcView.vue`, `src/components/GrafikLeveyJennings.vue`.

| 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|
| <img src="screenshot/T-07-qc-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-07-qc-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-07-qc-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-07-qc-1440-sesudah.jpg" width="200"> |

### T-08 Inventory › Ringkasan (Tahap C)

- Dua kolom hanya bila masing-masing paling sedikit 22rem; di 1024 px bertumpuk.
- Tabel dibungkus wadah bergulir. Nomor lot dan tanggal ED tidak terbelah; "(14 hari)" boleh turun ke baris
  berikutnya.
- Pemakaian tertunda: 5 terbaru (urut `created_at` menurun), lalu tombol "Lihat semua (25) di Stok".
- Berkas: `src/views/inventory/RingkasanInv.vue`.

| 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|
| <img src="screenshot/T-08-ringkasan-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-08-ringkasan-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-08-ringkasan-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-08-ringkasan-1440-sesudah.jpg" width="200"> |

### T-09 Log suhu (Tahap D)

Kolom Lokasi minimal 9rem. Kotak sesi mengikuti lebar kolomnya (`min-width: 120px` dihapus). Rentang dan kode
lokasi tidak dilipat, dan tabel ada di wadah bergulir. Di 1024 px nama lokasi sebelumnya terlipat 3–6 baris.
Berkas: `src/views/inventory/SuhuInv.vue`.

| 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|
| <img src="screenshot/T-09-suhu-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-09-suhu-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-09-suhu-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-09-suhu-1440-sesudah.jpg" width="200"> |

### T-10 Nilai kritis: kolom waktu (Tahap D)

Jam dan selisihnya ("+5 menit", "masih berjalan") tidak dilipat di kelima kolom waktu. Foto 1024 diambil setelah
tabel digulir ke kanan supaya kolom waktu terlihat. Berkas: `src/features/critical/CriticalList.vue`.

| 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|
| <img src="screenshot/T-10-nilai-kritis-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-10-nilai-kritis-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-10-nilai-kritis-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-10-nilai-kritis-1440-sesudah.jpg" width="200"> |

### T-11 Alat lab: perintah di kotak layanan mati (Tahap D)

Perintah `systemctl start lis-alat` dan `lis alat jalankan` tidak dilipat. Test menyapu lebar 1024–1440 px per 16
px. Di kode lama perintah terbelah di 1088–1360 px, tidak di 1024 atau 1440, jadi fotonya diambil di 1280 px.
Berkas: `src/views/AlatView.vue`.

| 1280 sebelum | 1280 sesudah |
|---|---|
| <img src="screenshot/T-11-alat-lab-1280-sebelum.jpg" width="480"> | <img src="screenshot/T-11-alat-lab-1280-sesudah.jpg" width="480"> |

### T-12 Filter Daftar order dan tab Master data (Tahap D)

- Daftar order: setiap filter punya basis kecil yang tumbuh sampai lebar semula (280/160/190/170 px). Di 1024 px
  keempatnya satu baris dan petunjuk "No. lab, No. RM, atau nama" utuh. Di 1440 px lebarnya sama dengan sebelumnya.
- Master data: di bawah 1100 px tab dirapatkan (padding 0.6rem), jadi ketujuh tab satu baris.
- Berkas: `src/views/OrderDaftarView.vue`, `src/views/master/MasterView.vue`.

| Foto | 1024 sebelum | 1024 sesudah | 1440 sebelum | 1440 sesudah |
|---|---|---|---|---|
| Daftar order | <img src="screenshot/T-12-order-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-12-order-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-12-order-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-12-order-1440-sesudah.jpg" width="200"> |
| Master data | <img src="screenshot/T-12-master-1024-sebelum.jpg" width="200"> | <img src="screenshot/T-12-master-1024-sesudah.jpg" width="200"> | <img src="screenshot/T-12-master-1440-sebelum.jpg" width="200"> | <img src="screenshot/T-12-master-1440-sesudah.jpg" width="200"> |

## Hasil test

Hasil terakhir: 30-12-2026, sesudah branch ini bertumpuk di atas `feature/dokter-no-wa`. Dua baris terakhir
dijalankan 29-12-2026, sebelum itu.

| Perintah (di `frontend/`, kecuali backend) | Hasil |
|---|---|
| `npm run typecheck` | bersih |
| `npx vitest run` | **479 lulus** (43 berkas) |
| `cd backend && uv run pytest` | **394 lulus** (branch ini tidak mengubah backend) |
| `npx playwright test -c playwright.tata-letak.config.ts` | **54 lulus**, 40 dilewati (foto, hanya jalan bila `FOTO_TATA_LETAK` diisi) |
| `npx playwright test -c playwright.dashboard.config.ts` | 116 lulus, 2 dilewati. Run pertama: 1 test gagal sekali (lihat Temuan lain) |
| `npx playwright test -c playwright.kritis-wa.config.ts` | 45 lulus (29-12-2026) |
| `npx playwright test -c playwright.koneksi-alat.config.ts` | 35 lulus, 1 dilewati (29-12-2026) |

Test baru: `e2e/tata-letak/tahap-a.spec.ts`, `tahap-a.flag-mati.spec.ts`, `tahap-b.spec.ts`, `tahap-c.spec.ts`,
`tahap-d.spec.ts` (server mock 5194 dan server tanpa flag 5195, di 1440x900 dan 1024x768); unit
`src/lib/tabel.test.ts`, `src/components/GrafikLeveyJennings.test.ts`, dan test JalurNotifikasi/AlarmProvider/AppLayout
di Tahap A. Setiap test e2e baru dijalankan lebih dulu terhadap kode lama dan gagal dengan alasan temuannya, mis.
"dokumen 1058 px > layar 1024", "nomor lot 2 baris", "perintah terbelah di 1088 px".

**Pembanding piksel dibuat ulang.** Tahap A mengubah banner dan jarak menu, jadi pembanding piksel flag mati
dibuat ulang setelah selisihnya diperiksa (hanya banner dan tanda gulir menu): dashboard 25–26 (23–24 disimpan
sebagai arsip), koneksi-alat 31 (selisih 19 px terhadap 24, yaitu chevron menu).

**Cara mengambil ulang foto:**

```bash
cd frontend
# sesudah (kode sekarang)
FOTO_TATA_LETAK=sesudah FOTO_TAHAP=ABCD npx playwright test -c playwright.tata-letak.config.ts foto
# sebelum: FRONTEND_LAMA menunjuk salinan kode lama (git archive commit sebelum tahap itu, dengan node_modules)
FRONTEND_LAMA=/path/ke/kode-lama/frontend FOTO_TATA_LETAK=sebelum FOTO_TAHAP=C npx playwright test -c playwright.tata-letak.config.ts foto
```

## Keputusan yang diambil sendiri

| Keputusan | Alasan |
|---|---|
| T-01: satu komponen jalur chip untuk semua sumber, dengan dan tanpa flag | Audit menemukan dua sumber banner yang tidak saling tahu. Satu jalur bisa mengurutkan, menyembunyikan di halaman tujuan, dan meringkas jadi "+N lainnya". |
| T-01: kalimat lengkap lama tetap ada (pembaca layar, `title`, daftar "+N lainnya") | Chip ringkas cukup untuk mata, tetapi isi lengkapnya tidak boleh hilang. Test unit memeriksa kalimatnya sama persis dengan banner lama. |
| T-04: dialog Pengguna tidak diubah | Formnya pendek dan muat di 768 px. Berkas yang sama diubah besar di `feature/dokter-no-wa`, jadi perubahan yang tidak perlu hanya menambah konflik. |
| T-04: tombol Simpan di kaki, tersambung lewat atribut `form` | Enter di isian tetap menyimpan, dan tombolnya selalu terlihat walau isi dialog digulir. |
| T-05: kolom pertama tetap di kiri dan kolom aksi tetap di kanan (`fixed`) | Tanpa itu, di 1024 px tombol Ubah ada di x≈1200–1320, di luar layar, dan bilah gulir baru terlihat saat kursor di atas tabel. |
| T-05: `word-break: normal` hanya lewat kelas `.tabel-data` | Bawaan Naive UI (`break-word`) yang memecah "Userna me". Kelas dipasang per tabel supaya tabel lain tidak berubah diam-diam. |
| T-07: label Westgard dibalik ke sisi lain titik, bukan `ATAS` 12 → 26 seperti usulan audit | Geometri grafik dan posisi titik tidak berubah, jadi grafik lama dan baru tetap bisa dibandingkan. Tambahan ruang atas juga tidak menolong label di tepi bawah. |
| T-07: panel ditumpuk di bawah 1100 px, bukan sekadar `minmax(0, 1fr)` | Dengan `minmax` saja halaman tidak lagi melebar, tetapi tombol "Hasil pasien" (tindak lanjut QC ditolak) tersembunyi di balik gulir dan setiap baris setinggi ±100 px. |
| T-08: "Lihat semua" membuka tab **Stok**, bukan tab Pemakaian seperti usulan audit | Daftar lengkap pemakaian tertunda memang ada di tab Stok ("Pemakaian tertunda (N)"). Tab Pemakaian tidak punya daftar itu. |
| T-08: nama barang dan lokasi boleh dilipat di tanda hubung ("(dekat HM-50)" menjadi "HM-" dan "50)") | Itu teks biasa dan pelipatannya wajar. Yang dijaga utuh hanya nomor lot dan tanggal ED, karena keduanya dibaca dan dicocokkan sebagai kode. |
| T-11: foto di 1280 px | Bug tidak muncul di 1024 maupun 1440. Test menyapu semua lebar di antaranya. |
| T-12: basis kecil yang tumbuh, bukan basis lebar yang menyusut | Dengan `flex-wrap`, item pindah ke baris berikutnya lebih dulu sebelum sempat menyusut. |
| Foto "sebelum" diambil dari kode lama yang dijalankan terpisah | Dengan data, langkah, dan ukuran yang sama persis, pasangan foto hanya berbeda karena perbaikannya. |

## Ditunda atau tidak dikerjakan

| Butir | Alasan |
|---|---|
| Dialog Pengguna (bagian T-04) | Muat di layar; berkasnya bentrok dengan `feature/dokter-no-wa` (lihat Keputusan). |
| Kotak merah "Layanan interfacing tidak berjalan" di Alat lab tetap ada di samping status "Layanan interfacing tidak berjalan" di setiap baris alat (bagian T-01) | Chip di jalur notifikasi sudah disembunyikan di halaman ini. Kotak itu satu-satunya tempat perintah untuk menyalakan layanan; status per baris adalah desain tabel koneksi alat. Menghapus salah satunya perlu keputusan produk. |
| "Pakai pasien" di Ringkasan inventory terlipat dua baris di 1440 px | Kosmetik, di luar audit. Bisa ikut putaran berikutnya. |
| Putaran kedua audit: detail order, input hasil per order, halaman cetak, tampilan peran Analis dan Dokter PK, toast sesudah simpan | Belum tercakup audit 27-12-2026 (lihat dokumen audit). Perlu data order hari ini dan sesi per peran. |

## Temuan lain selama pengerjaan

- **Test e2e koneksi-alat `alat_lambat` sekali gagal** saat menjalankan seluruh suite: halaman dimuat ulang di
  tengah test ketika server Vite baru menyala (muat penuh pertama). Diulang 3 kali, lulus semua. Belum diperbaiki;
  kemungkinan perlu pemanasan server sebelum test pertama.
- **Test e2e dashboard `kritis-wa-mati.spec.ts:25` sekali gagal** (proyek `kritis-wa-mati-1024`) pada run
  pertama sesudah branch ini ditumpuk di atas `feature/dokter-no-wa`. Diulang: lulus sendiri, lulus di seluruh
  suite, dan 40/40 pada 10 ulangan. Penyebab belum diketahui; dicatat di `frontend/docs/temuan-lain.md` butir 5.
- **Log "ResizeObserver loop completed with undelivered notifications"** muncul di suite kritis-wa. Log yang sama
  muncul di kode lama (`feature/dashboard-baru`), jadi bukan dari perubahan ini.
- **Peringatan `VUE_ROUTER_R0100` (param "rest" dibuang)** di suite kritis-wa. Sudah ada sebelumnya.

## Risiko dan rollback

Perubahan hanya tampilan, tanpa perubahan data atau API. Risiko utamanya tata letak di ukuran layar yang tidak
diuji (di bawah 1024 px atau di atas 1920 px), dan pembanding piksel suite lain yang perlu dibuat ulang bila ada
perubahan banner berikutnya.

Rollback: `git revert` dari tahap terbaru ke yang lama (commit Tahap D, C, B, lalu A; hash-nya lihat di riwayat
main setelah merge). Kode tampilan
tiap tahap berdiri sendiri, tetapi berkas test bersama (`e2e/tata-letak/lis.ts`, `foto.spec.ts`) diubah di setiap
tahap. Jadi me-revert satu tahap di tengah akan bentrok di berkas test itu. Untuk membatalkan satu temuan saja,
kembalikan berkas `src/` temuan itu dan hapus test tahapnya. Deploy cukup membangun ulang frontend
(`npm ci && npm run build`); tidak ada migrasi.
