# Nilai kritis dan validasi online dokter via WhatsApp

Fitur ini membuat nilai kritis tidak bisa terlewat dan mempercepat validasi dokter. Saat hasil kritis keluar, PC
Analis dan Koordinator menampilkan modal alarm berbunyi yang baru selesai setelah laporan lengkap disimpan (tindakan,
nama penerima, read-back). Bila dokter belum merespons sampai batas waktu, alarm eskalasi berbunyi lagi dan
permintaan diteruskan ke dokter cadangan. Dokter Patologi Klinik menerima tautan WhatsApp tanpa data pasien, membuka
hasil di HP, lalu memutuskan dengan membalas WhatsApp (`SETUJU A7K2` atau `ULANG A7K2 <alasan>`). Pada tahap uji
coba hasil dibuka tanpa OTP dan **hanya dengan data dummy**; OTP tetap tersedia dan aktif bila API mengirim
`otp_required: true` (lihat "Risiko dan keputusan").
Balasan itu menjadi validasi Dokter PK yang sudah ada di LIS. Lab melihat status kiriman dan balasan per permintaan,
dan selalu diarahkan ke telepon bila WhatsApp gagal.

**Status per 22-12-2026**

| Bagian | Status |
|---|---|
| Frontend | **Selesai** (tahap 1–6, plus mode uji coba tanpa OTP): layar lab, halaman dokter, mock untuk demo, 143 unit test, 45 test end-to-end, pemeriksaan aksesibilitas otomatis. |
| Backend | **Belum ditemukan.** Tidak ada endpoint fitur ini di `backend/` maupun di branch remote (diperiksa 22-12-2026); semua masih dijawab mock MSW. Pemetaan per endpoint di [`../api-mapping-wa.md`](../api-mapping-wa.md); kebutuhan dan urutan prioritas di [`../api-requests.md`](../api-requests.md). |
| Mode halaman dokter | **Uji coba tanpa OTP, data dummy saja** (keputusan 22-12-2026). OTP diaktifkan lagi lewat `otp_required` dari API, tanpa mengubah frontend. |
| Feature flag | **Mati secara bawaan.** Build produksi biasa tidak memuat layar baru; dialog lapor kritis lama di halaman Hasil tetap dipakai. |
| Siap produksi | Belum. Lihat "Checklist kesiapan go-live" dan "Checklist uji manual". |

## Cara mengaktifkan

Flag dibaca saat build (`src/features/critical/flag.ts`), bukan saat aplikasi berjalan. Menyalakan atau mematikannya
berarti build ulang dan deploy ulang.

**1. Demo dengan mock (sekarang).**

```bash
cd frontend
npm run dev:mock        # vite --mode mock: flag menyala, MSW menjawab endpoint fitur ini
```

Buka `http://localhost:5173`. Mock hanya menjawab endpoint fitur ini. Login, menu, order, dan hasil tetap memakai
backend LIS asli lewat proxy `/api` ke `127.0.0.1:8000`, jadi **backend lokal harus jalan** dan perlu akun Analis
serta Admin untuk demo layar lab. Halaman dokter (`/validasi/...`) tidak butuh login. Data mock hanya ada di memori
tab browser dan hilang saat tab ditutup; tidak ada yang ditulis ke database.

**2. Setelah backend siap.**

```bash
cd frontend
VITE_FITUR_KRITIS_WA=true npm run build
```

Nyalakan hanya setelah semua butir wajib di "Checklist kesiapan go-live" terpenuhi. Mode mock tidak boleh dipakai
untuk build produksi: `mockServiceWorker.js` dan kode mock memang dibuang dari build biasa, tetapi `vite build
--mode mock` akan menyertakannya.

**Mematikan lagi.** Build ulang tanpa `VITE_FITUR_KRITIS_WA` (atau dengan nilai selain `true`). Route
`/nilai-kritis` dan `/validasi/:token` tidak terdaftar, tidak ada panggilan ke `/critical-cases` atau
`/validation-*`, dan dialog lapor kritis lama kembali menjadi satu-satunya jalur. Ini juga rencana mundur bila ada
masalah setelah go-live; data yang sudah dicatat backend tetap ada.

## Panduan demo (±10 menit)

Untuk tim lab dan investor. Semua data fiktif. Skenario dipilih dengan `?scenario=` di URL dan diingat per tab
sampai diganti.

**Persiapan (sebelum penonton datang).** Backend lokal jalan, `npm run dev:mock` jalan, Chrome dengan speaker
menyala. Dua jendela berdampingan di **profil browser yang sama**: kiri layar lab (login sebagai Analis), kanan
halaman dokter dengan DevTools mode perangkat 390x844 supaya terlihat seperti HP. Muat setiap URL sekali supaya tidak
ada jeda saat demo. Jangan tekan "Kirim" di WhatsApp: nomor tujuan di mock (`6281100000000`) adalah contoh dan bisa
saja milik orang lain.

| Langkah | URL (`localhost:5173`) | Yang ditunjukkan | Durasi |
|---|---|---|---|
| 1. Suara alarm | `/?scenario=normal` (Analis) | Banner "Aktifkan suara alarm nilai kritis". Browser memblokir suara sampai ada satu klik, jadi lab cukup sekali klik per sesi. Klik "Aktifkan suara". | 0:30 |
| 2. Nilai kritis masuk | `/nilai-kritis?scenario=multi_critical` | Modal berbunyi dengan antrean tiga pasien, tidak bisa ditutup dengan Esc. "Tangani" mencatat waktu respons. Formulir: simpan tanpa read-back ditolak, centang read-back lalu simpan. Status di daftar berubah menjadi "Menunggu validasi dokter". Tunjukkan "Perkecil" dan bar "laporan belum disimpan". | 2:00 |
| 3. Eskalasi | `/nilai-kritis?scenario=escalated` | Modal eskalasi berbunyi lagi dengan arahan menelepon Dokter PK; baris eskalasi di urutan teratas daftar. Pesan: tidak ada kasus yang diam-diam menunggu. | 1:00 |
| 4. WhatsApp gagal | `/hasil?tahap=validasi&scenario=wa_failed` | Panel "Validasi dokter lewat WhatsApp": baris Gagal merah di atas dengan arahan telepon. "Kirim ulang" mengubahnya menjadi Terkirim; "Riwayat" menunjukkan siapa yang mengirim ulang. "Kirim ke dokter cadangan" mengganti dokter tujuan. | 1:30 |
| 5. Dokter memutuskan | Kanan: `/validasi/tautan-contoh?scenario=waiting_reply`. Kiri: `/hasil?tahap=validasi&scenario=waiting_reply` | Kanan: tahap uji coba, hasil langsung terbuka tanpa OTP dengan label "Mode uji coba" di kop (untuk menunjukkan OTP: `?scenario=with_otp`, kode `123456`). Hasil dengan baris KRITIS dan riwayat, panel "Balas lewat WhatsApp" dengan kode A7K2. Arahkan kursor ke "Setujui lewat WhatsApp" (membuka WhatsApp dengan teks `SETUJU A7K2` terisi; tidak perlu diklik). Buka kotak "Demo: simulasikan balasan dokter" dan pilih SETUJU. Status kanan menjadi "Disetujui pukul …"; jendela kiri ikut berubah dengan kolom "Balasan dokter". | 3:00 |
| 6. Balasan bermasalah | Kiri: `/hasil?tahap=validasi&scenario=reply_unrecognized`, lalu `...&scenario=reply_wrong_number` | Balasan "Oke, nanti saya lihat" tampil kuning sebagai "Balasan tidak dikenali" dengan arahan telepon. Balasan SETUJU dari nomor lain diabaikan: status tetap Dibaca, riwayat mencatat "Balasan dari nomor tidak dikenal – diabaikan". | 0:45 |
| 7. Pengaman tautan | Kanan: `/validasi/tautan-contoh?scenario=conflict`, lalu `?scenario=expired` | Hasil yang sudah diputuskan dokter lain tidak bisa diputuskan dua kali: tampil siapa dan jam, tanpa data pasien. Tautan kedaluwarsa tidak bisa dibuka. | 0:45 |
| 8. Peran lain | Keluar, masuk sebagai Admin: `/?scenario=escalated`, lalu `/hasil?tahap=validasi&scenario=wa_failed` | Admin dan Dokter PK hanya melihat banner ringkas tanpa bunyi dan tanpa modal. Arahan telepon tetap ada, tombol kirim ulang tidak ada. Bila ada waktu: Dokter PK di `/nilai-kritis?scenario=critical` bisa "Tangani dan lapor" lewat dialog biasa. | 0:30 |

Total sekitar 10 menit. Bila waktu tinggal 5 menit, cukup langkah 2, 4, dan 5.

**Bila ada yang tidak sesuai.** Modal tidak muncul: pastikan login sebagai Analis atau Koordinator, bukan Admin.
Jendela kiri tidak ikut berubah di langkah 5: kedua jendela harus di profil browser yang sama dan memakai
`?scenario=` yang sama; muat ulang jendela kiri dengan URL langkah 5. Ingin mengulang satu langkah dari awal: muat
ulang halaman (F5), data mock disusun ulang dari awal.

## Latar dan keputusan

Nilai kritis yang terlambat dilaporkan adalah risiko keselamatan pasien. Saat ini analis baru tahu ada nilai
kritis ketika membuka halaman Hasil, dan banner "kritis terlambat lapor" baru muncul setelah batas 30 menit lewat.
Fitur ini menambahkan:

1. **Alarm di layar lab** (Analis dan Koordinator): modal yang tidak bisa ditutup dengan Esc atau klik di luar,
   bunyi berulang, antrean bila ada beberapa kasus, dan formulir laporan yang mewajibkan tindakan, nama penerima,
   dan read-back.
2. **Pemantauan ringan** untuk Admin dan Dokter PK: banner ringkas dengan jumlah eskalasi dan kasus baru, tanpa
   bunyi dan tanpa modal.
3. **Status WhatsApp** per permintaan validasi di layar lab (tahap 3), dengan arahan telepon bila pengiriman gagal.
4. **Halaman dokter** `/validasi/:token` (tahap 4): dokter membuka tautan WhatsApp, melihat hasil (tahap uji coba:
   tanpa OTP; dengan OTP bila `otp_required` true), lalu **memutuskan dengan membalas WhatsApp** (`SETUJU A7K2`, `ULANG A7K2 <alasan>`, …). Halaman ini tidak
   punya tombol keputusan; ia menyiapkan teks balasan dan menampilkan status balasan yang dibaca backend.

Keputusan yang sudah disepakati:

| Keputusan | Isi |
|---|---|
| Route halaman dokter | `/validasi/:token`. `/v/:kode` (QR di lembar hasil cetak) tidak diubah. |
| Satu jalur data | `/critical-cases` adalah lapisan di atas data lapor-kritis yang sudah ada. Balasan `SETUJU` = validasi Dokter PK yang sudah ada (`services/hasil.validasi`); balasan `ULANG` = pengembalian yang sudah ada (`services/hasil.kembalikan`). |
| Cara dokter memutuskan | Lewat balasan WhatsApp yang dibaca backend, bukan tombol web. Lab tidak bisa menyetujui atas nama dokter. |
| Batas eskalasi | Memakai setelan `batas_lapor_kritis_menit` (bawaan 30 menit) yang sama dengan banner "kritis terlambat lapor". Frontend tidak menyimpan angka sendiri; batas datang dari API lewat `escalation_due_at`. |
| Feature flag | Layar baru aktif bila `VITE_FITUR_KRITIS_WA=true` atau mode mock. Selama flag mati, dialog lapor kritis lama di halaman Hasil tetap dipakai. |
| Peran alarm | Modal dan bunyi hanya untuk Analis dan Koordinator. Admin dan Dokter PK cukup banner. |
| Peran lapor (keputusan 21-12-2026) | Analis dan Koordinator melapor lewat modal alarm. **Dokter PK** juga boleh menangani dan melapor, tetapi hanya dari halaman Nilai kritis lewat dialog biasa (tanpa alarm). Admin hanya memantau. |
| Urutan antrean | Kasus yang berbunyi (eskalasi, lalu kasus baru terlama) di depan. "Perkecil" hanya bisa saat tidak ada yang berbunyi. |
| Library | `@tanstack/vue-query`, `msw` (dev), dan `@axe-core/playwright` (dev, tahap 5, untuk cek aksesibilitas). Tidak ada library lain tanpa persetujuan. |
| Kualitas | Typecheck ketat (`vue-tsc -b`). ESLint menyusul terpisah. |

## Layar yang sudah ada

| Layar | Route / tempat | Komponen | Status yang ditampilkan |
|---|---|---|---|
| Alarm nilai kritis | Semua halaman, di atas isi (`AppLayout`) | `features/critical/AlarmProvider.vue`, `CriticalModal.vue`, `HandleForm.vue`, `SoundActivationBanner.vue` | Kasus baru, eskalasi, laporan belum disimpan (diperkecil), suara belum aktif, pemantauan terputus |
| Banner ringkas | Semua halaman, Admin dan Dokter PK | `AlarmProvider.vue` (bagian `.pantau`) | Jumlah eskalasi, jumlah kasus baru |
| Daftar nilai kritis hari ini | `/nilai-kritis` (menu Analitik, hanya saat flag aktif) | `views/NilaiKritisView.vue`, `features/critical/CriticalList.vue` | Eskalasi, Baru, Ditangani, Menunggu validasi dokter, Selesai |
| Dialog laporan Dokter PK | `/nilai-kritis`, tombol "Tangani dan lapor" (kasus Baru) atau "Isi laporan" (kasus Ditangani); hanya Dokter PK | `features/critical/LaporDialog.vue` (memakai `HandleForm.vue` yang sama) | Dialog biasa tanpa bunyi dan denyut, bisa ditutup dengan Esc atau "Tutup"; galat wajib isi sama dengan modal alarm; galat server |
| Validasi dokter lewat WhatsApp | `/hasil?tahap=validasi` (tab "Perlu validasi", di atas daftar order; hanya saat flag aktif) | `features/validation/lab/PendingValidationList.vue`, `WaStatusBadge.vue`, `ResendActions.vue`, `WaLogsDrawer.vue` | Menunggu dikirim, Terkirim, Dibaca, Dokter sudah menerima, Balasan tidak dikenali, Gagal, Disetujui, Diminta ulang, Kedaluwarsa; kolom "Balasan dokter" (perintah, jam, nomor tersamar, catatan/alasan, atau "Belum membalas"); juga memuat, kosong, galat muat, sedang mengirim ulang, galat kirim ulang |
| Riwayat WhatsApp | Drawer dari tombol "Riwayat" di tiap baris | `features/validation/lab/WaLogsDrawer.vue` | Ringkasan "Balasan dokter" di atas. Pesan keluar: waktu, dokter, nomor tersamar, status, "Dikirim ulang oleh …" atau "Dikirim otomatis oleh sistem", pesan galat gateway. Balasan masuk: teks apa adanya, nomor pengirim tersamar, perintah yang terbaca, dan alasan bila diabaikan (mis. "Balasan dari nomor tidak dikenal – diabaikan") |
| Badge status WhatsApp per kasus | `/nilai-kritis`, kolom Validasi dokter (hanya baca) | `features/critical/CriticalList.vue` memakai `WaStatusBadge.vue` | Sama dengan panel WA; tampil bila API mengirim `wa_status` (usulan field, lihat `api-requests.md`) |
| Catatan dokter (WhatsApp) | `/hasil/order/:id`, panel baca-saja di atas tabel hasil (hanya saat flag aktif dan order punya permintaan WA) | `features/validation/lab/DoctorNotesPanel.vue` | Dokter tujuan, kode balasan, status WA, keputusan (siapa, kapan), catatan dengan sumbernya |
| Halaman validasi dokter | `/validasi/:token` (publik, tanpa layout lab, hanya saat flag aktif) | `views/ValidasiDokterView.vue`, `features/validation/doctor/` (`Landing`, `OtpForm`, `ReplyStatus`, `ResultReview`, `WhatsAppReplyPanel`, `EndStates`, `useValidasiDokter`, `alur`), `features/validation/balasan.ts`, `hooks/useIdleLogout.ts` | Memuat; label "Mode uji coba" di kop selama `otp_required` false; pembuka normal/kritis (hanya bila `otp_required` true); OTP kosong, salah dengan sisa percobaan, percobaan habis, hitung mundur dan kirim ulang; hasil dengan status balasan (menunggu, disetujui, disetujui dengan catatan, diminta ulang, konfirmasi diterima, catatan tercatat, balasan tidak dikenali, status gagal diperbarui); panel balas WA (sebelum dan sesudah diputuskan, kode tersalin); kedaluwarsa, sudah dipakai, dibatalkan, tautan tidak dikenali, sudah divalidasi dokter lain, gagal jaringan dengan "Coba lagi", sesi berakhir, peringatan dan keluar otomatis |

**Aturan peran di panel WA (keputusan tahap 3).** Tombol "Kirim ulang" dan "Kirim ke dokter cadangan" hanya
dirender untuk Analis dan Koordinator (Koordinator mewarisi Analis). Untuk Admin dan Dokter PK tombolnya tidak ada
sama sekali, baik di baris Gagal maupun di drawer riwayat; arahan "WhatsApp gagal terkirim. Hubungi dokter lewat
telepon." tetap tampil untuk semua peran. Diuji di `PendingValidationList.test.ts` (4 test). Backend tetap harus
menolak kirim ulang dari peran lain (403), lihat `api-requests.md`.

**Lama status akhir tampil.** Berapa lama baris Disetujui, Diminta ulang, dan Kedaluwarsa tetap ada di daftar
ditentukan backend. Frontend tidak memfilter per shift dan menampilkan apa pun yang dikirim API; aturan usulan
dicatat di `api-requests.md`.

**Status WhatsApp di lab (tahap 3).** Data dari `usePendingValidations` (TanStack Query, tiap 15 detik, kunci
`['validation-requests', 'pending']`; riwayat per baris `['validation-requests', id, 'wa-logs']`, hanya dimuat
selama drawer terbuka). Urutan baris (`features/validation/lab/logika.ts`): Gagal paling atas; lalu Balasan tidak
dikenali, Kedaluwarsa, dan Diminta ulang (perlu tindakan lab); lalu yang masih menunggu dokter, termasuk Dokter
sudah menerima (kritis dulu, lalu yang paling lama menunggu); Disetujui paling bawah. Baris Balasan tidak dikenali
disorot kuning dengan teks balasan apa adanya dan arahan "Hubungi dokter untuk mengirim ulang sesuai format."; di
layar lab tidak ada tombol setujui di mana pun, karena keputusan hanya datang dari balasan dokter. Baris Gagal disorot merah dengan arahan "WhatsApp gagal terkirim. Hubungi dokter lewat
telepon." dan tombol "Kirim ulang" serta "Kirim ke dokter cadangan"; tombol nonaktif selama mengirim, status baris
langsung diperbarui dari respons tanpa menunggu polling. Bila kirim ulang gagal, pesan tetap mengarahkan ke telepon.
Warna: merah hanya untuk Gagal, kuning untuk yang menunggu dokter dan Balasan tidak dikenali (dengan latar), hijau
Disetujui, biru Diminta ulang dan Dokter sudah menerima, abu-abu Kedaluwarsa; selalu ikon + teks. Panel dimuat sebagai komponen asinkron, jadi halaman Hasil tidak membawa kodenya
saat flag mati.

Data kasus diambil dengan `usePollingCases` (TanStack Query, setiap 15 detik, juga saat tab di latar). Logika
antrean dan urutan ada di `features/critical/logika.ts`; status "sudah dikenali" disimpan di store
`stores/alarmKritis.ts`.

**Keterlambatan antar layar.** Kasus yang ditangani di satu PC baru hilang dari PC lain pada polling berikutnya,
paling lama sekitar 15 detik. Ini disetujui untuk tahap ini. Bila backend menyediakan SSE atau WebSocket,
`usePollingCases` cukup diganti sumber datanya (kunci query tetap `['critical-cases', 'today']`) dan jeda ini hilang.

**Pengenalan eskalasi** saat ini disimpan di memori layar: bila halaman dimuat ulang, eskalasi yang sudah
ditekan "Tangani" berbunyi lagi. Backend diminta mencatat siapa dan kapan menekan "Tangani" pada eskalasi
(lihat `api-requests.md`); setelah itu status ini dibaca dari API.

## Alur kritis di lab

```mermaid
flowchart TD
  A[Hasil keluar dengan flag kritis] --> B{Peran yang login}
  B -->|Analis / Koordinator| C[Modal alarm + bunyi berulang]
  B -->|Admin / Dokter PK| D[Banner ringkas, tanpa bunyi]
  C --> E[Tekan Tangani: catat waktu respons]
  E --> F[Formulir: tindakan, penerima, jabatan, waktu, cara, read-back]
  F -->|Belum lengkap| F
  F -->|Simpan| G[Menunggu validasi dokter]
  G -->|Dokter menyetujui| H[Selesai]
  G -->|Lewat batas_lapor_kritis_menit| I[Eskalasi: modal + bunyi lagi, arahan telepon Dokter PK]
  I --> E
```

### Alur WhatsApp dan eskalasi

Bagian yang dikerjakan backend (kirim, penjadwal eskalasi, webhook) ditandai "Backend"; frontend hanya membaca
statusnya lewat polling.

```mermaid
flowchart TD
  A[Laporan nilai kritis disimpan] --> B[Backend: kirim WA ke dokter jaga, isi hanya kode dan tautan /validasi/token]
  B -->|gagal| F[Lab: baris Gagal merah + arahan telepon]
  F -->|Analis / Koordinator| F1[Kirim ulang atau Kirim ke dokter cadangan]
  F1 --> B
  B -->|terkirim / dibaca| C{Balasan sah dari dokter tujuan sebelum escalation_due_at?}
  C -->|TERIMA / CATATAN| D[Eskalasi berhenti, status Dokter sudah menerima]
  C -->|SETUJU| S[Disetujui = validasi Dokter PK]
  C -->|ULANG + alasan| U[Diminta ulang = kembali ke analis]
  C -->|tidak membalas / balasan tidak dikenali| E[Backend: status escalated]
  D --> C2{Dokter memutuskan?}
  C2 -->|SETUJU| S
  C2 -->|ULANG + alasan| U
  E --> G[Backend: kirim WA otomatis ke dokter cadangan]
  E --> H[Lab: modal eskalasi + bunyi, arahan telepon Dokter PK]
  H --> H1[Analis menekan Tangani dan menelepon]
  G --> C
```

Balasan dari nomor selain dokter tujuan tidak mengubah apa pun dan hanya tercatat di riwayat. Balasan tidak dikenali
dari dokter tujuan membuat baris kuning dengan arahan telepon, tetapi tidak menghentikan eskalasi.

## Halaman validasi dokter (tahap 4)

Dokter membuka tautan dari WhatsApp di HP. Tidak ada login LIS. Cara masuk ditentukan `otp_required` dari
`GET /validation-links/:token`:

- **`false` atau tidak dikirim (bawaan, tahap uji coba, data dummy saja):** setelah tautan dicek aktif, halaman
  memanggil `POST /validation-links/:token/open` dan langsung menampilkan hasil. Kop menampilkan label kecil
  "Mode uji coba". Layar sesi berakhir dan keluar otomatis menawarkan "Buka lagi" (bukan OTP baru).
- **`true`:** pembuka tanpa data pasien, lalu OTP ke nomor dokter yang terdaftar, seperti sebelumnya. Komponen
  `Landing` dan `OtpForm` tidak dihapus; tidak ada label uji coba.

Setelah melihat hasil, dokter **memutuskan dengan membalas WhatsApp** ke nomor LIS. Halaman ini hanya menyiapkan
teks balasan (tautan `wa.me`) dan menampilkan status yang dibaca backend dari balasan itu. Desain mobile-first
(diuji 390x844), tombol minimal 44–48 px, angka rata (tabular), kode (No. RM, nomor HP, OTP, kode balasan) memakai
huruf mono. Merah hanya untuk nilai kritis dan galat, kuning untuk menunggu; ikon selalu disertai teks.

```mermaid
flowchart TD
  A[Buka /validasi/:token] --> B[GET /validation-links/:token]
  B -->|expired / used / revoked| Z1[Layar akhir sesuai status]
  B -->|404| Z2[Tautan tidak dikenali]
  B -->|gagal jaringan| Z3[Tidak bisa terhubung + Coba lagi]
  B -->|active, otp_required false/tidak ada: uji coba| O[POST .../open: access_token di memori, label Mode uji coba]
  O --> F
  B -->|active, otp_required true| C[Pembuka: tanpa data pasien, label NILAI KRITIS bila kritis]
  C -->|Kirim kode OTP| D[POST .../otp: nomor tersamar, hitung mundur kirim ulang]
  D --> E[Isi 6 angka, POST .../otp/verify]
  E -->|401| E2[Kode salah, sisa N percobaan; 0 = minta kode baru]
  E2 --> E
  E -->|200: access_token di memori| F[GET /validation-requests/:id]
  F -->|decision bukan pending, is_self false| L3[Sudah divalidasi dokter lain: siapa dan kapan]
  F --> G[Status balasan + hasil + panel Balas lewat WhatsApp]
  G -->|Setujui / Minta ulang / Tambah catatan| W[Buka WhatsApp, teks terisi: SETUJU A7K2 ...]
  W --> X[Dokter mengirim balasan ke nomor LIS]
  X --> Y[Backend: webhook gateway, baca perintah, cocokkan pengirim + kode]
  Y -->|cocok| Y1[SETUJU = validasi Dokter PK, ULANG = kembalikan ke analis, CATATAN, TERIMA]
  Y -->|tidak cocok| Y2[Dicatat sebagai balasan tak cocok, status tetap]
  Y1 & Y2 --> R[Balasan konfirmasi otomatis ke dokter]
  G -->|tiap 10 detik dan saat kembali ke tab| F
  G -->|10 menit tanpa aktivitas| N[Peringatan 1 menit, lalu keluar otomatis]
```

**Format balasan** (huruf besar/kecil sama saja; kode boleh tidak ditulis bila dokter membalas langsung pesan
notifikasi):

| Balasan | Arti | Status di lab |
|---|---|---|
| `SETUJU A7K2` | Setujui hasil | Disetujui |
| `SETUJU A7K2 <catatan>` | Setujui dengan catatan | Disetujui, catatan tampil di lab dan detail hasil |
| `ULANG A7K2 <alasan>` | Minta pemeriksaan ulang; alasan wajib (tanpa alasan dianggap tidak dikenali) | Diminta ulang |
| `CATATAN A7K2 <teks>` | Tambah catatan tanpa mengubah keputusan | Dokter sudah menerima (bila belum diputuskan) |
| `TERIMA A7K2` | Konfirmasi sudah menerima; menghentikan eskalasi | Dokter sudah menerima |
| lainnya | Tidak dikenali | Balasan tidak dikenali (kuning, arahan telepon) |

**Status di halaman dokter** (`ReplyStatus.vue`, teks dari `alur.statusBalasan`): "Menunggu balasan Anda";
"Disetujui pukul HH.MM" + catatan; "Diminta ulang pukul HH.MM" + alasan; "Konfirmasi diterima pukul HH.MM";
"Catatan tercatat pukul HH.MM"; "Balasan tidak dikenali, silakan kirim ulang sesuai format" + teks balasan.
Diperbarui otomatis tiap 10 detik dan langsung saat dokter kembali dari aplikasi WhatsApp (`visibilitychange`).
Bila pembaruan gagal jaringan, hasil tetap tampil dengan pesan "Status belum bisa diperbarui. Dicoba lagi
otomatis."; 401/410 mengakhiri sesi.

**Panel "Balas lewat WhatsApp"** (`WhatsAppReplyPanel.vue`): kode besar mono dengan tombol "Salin kode" (bila
clipboard ditolak, kode dipilih supaya bisa disalin manual); tautan "Setujui lewat WhatsApp" (`SETUJU A7K2 `),
"Minta ulang lewat WhatsApp" (`ULANG A7K2 `, dengan petunjuk alasan wajib), dan "Tambah catatan"
(`CATATAN A7K2 `), semuanya `https://wa.me/<wa_reply_number>?text=<teks ter-encode>`; ringkasan format. Setelah
keputusan tercatat, tombol Setujui dan Minta ulang disembunyikan; "Tambah catatan" tetap ada.

**Sudah diputuskan dokter lain.** `GET /validation-requests/:id` tetap 200 dan membawa `decision { status, by, at,
is_self }`. Bila `status` bukan `pending` dan `is_self` false, layar akhir "Hasil sudah divalidasi dokter lain"
tampil dengan nama dan jam, dan data pasien dibuang dari memori. Keputusan dokter ini sendiri (`is_self` true)
tetap menampilkan hasil dengan status Disetujui/Diminta ulang.

**Komponen.** `useValidasiDokter.ts` memegang alur (tahap `memuat → memuat_hasil → hasil → akhir` tanpa OTP, atau
`memuat → pembuka → otp → memuat_hasil → hasil → akhir` bila `otp_required` true; computed `modeUjiCoba` mengatur
label dan teks layar akhir) dan memetakan galat ke layar akhir lewat `alur.ts` (`akhirDariGalat`, `akhirDariKeputusan`). 410 dari server
memicu pemeriksaan ulang status tautan supaya layar akhirnya tepat (kedaluwarsa, sudah dipakai, atau dibatalkan).
Gagal jaringan saat verifikasi OTP tidak menutup layar: dokter cukup menekan tombolnya lagi. Hitung mundur kirim
ulang dihitung dari batas waktu, bukan dikurangi per detik, karena timer HP melambat saat tab di latar belakang.
Teks balasan dan tautan `wa.me` disusun di `features/validation/balasan.ts`.

**Keamanan halaman dokter.**
- Access token hanya di variabel memori dalam `useValidasiDokter` (bukan ref, bukan localStorage/sessionStorage/
  cookie). Muat ulang halaman = harus OTP lagi (tanpa OTP: tautan dibuka ulang lewat `open`, dan backend
  mencatatnya). Begitu layar akhir tampil, token, id permintaan, dan detail pasien dibuang dari memori.
- **Tahap uji coba tanpa OTP:** siapa pun yang memegang tautan bisa melihat hasil selama tautan aktif. Karena itu
  hanya boleh dipakai dengan data dummy; syarat sebelum data asli ada di "Risiko dan keputusan".
- Keluar otomatis setelah 10 menit tanpa ketukan, ketikan, atau guliran (`useIdleLogout`), dengan peringatan dan
  tombol "Tetap masuk" 1 menit sebelumnya. Gerakan mouse tidak dihitung.
- Pembuka (mode OTP) tanpa data pasien. `<title>` tetap "Validasi hasil lab" di semua layar (meta `judulPersis`).
- `validasi.html` (entri HTML kedua) membawa judul dan Open Graph umum, `robots noindex`, dan `referrer
  no-referrer`, karena pratinjau tautan WhatsApp membaca HTML tanpa menjalankan JavaScript. Di dev dan preview
  Vite mengarahkan `/validasi/*` ke berkas ini; di produksi perlu rewrite Caddy (diminta di `api-requests.md`).
- Panggilan API dokter memakai `credentials: 'omit'`, `cache: 'no-store'`, dan header `Authorization: Bearer`.
  Token tautan hanya ada di path permintaan; tidak ditampilkan dan tidak ditulis ke log. Aplikasi tidak menulis apa
  pun ke console. Yang muncul di console browser hanyalah log jaringan bawaan Chrome untuk respons 401/409/gagal,
  tanpa isi.

**Satu jalur data.** Balasan `SETUJU` harus sama dengan validasi Dokter PK yang sudah ada
(`services/hasil.validasi`: `validated_by`, pemisahan tugas, cek QC) dan `ULANG` sama dengan pengembalian ke analis
(`services/hasil.kembalikan`). Kebutuhan webhook, parser, pemetaan nomor WA ke pengguna LIS, balasan konfirmasi, dan
audit dicatat di `api-requests.md`.

**Di layar lab.** Kolom "Balasan dokter" di panel validasi WA, ringkasan dan baris "Balasan masuk" di drawer
riwayat, serta panel "Catatan dokter (WhatsApp)" di detail hasil (`GET /validation-requests?order_id=`, usulan).
Balasan dari nomor selain dokter tujuan hanya muncul di riwayat sebagai "Balasan dari nomor tidak dikenal –
diabaikan"; status tidak berubah.

## Rincian mock dan skenario

Cara menyalakan ada di "Cara mengaktifkan"; urutan demo di "Panduan demo". Bagian ini rincian semua skenario.
Buka `http://localhost:5173/...?scenario=<nama>`. Skenario diingat per tab (sessionStorage) sampai diganti.
Endpoint LIS lama (login, order, hasil) tetap ke backend; hanya endpoint fitur ini yang dijawab mock.
Di halaman `/nilai-kritis` mode mock ada tombol **Simulasikan nilai kritis baru**.
Halaman dokter: buka `http://localhost:5173/validasi/tautan-contoh?scenario=waiting_reply` (token apa pun diterima
mock); hasil langsung terbuka tanpa OTP (`otp_required: false`, bawaan semua skenario). Untuk alur OTP pakai
`?scenario=with_otp` (kode `123456`) atau `otp_wrong`. Skenario `expired`, `used`, `revoked`, `conflict`, dan
`network_error` menunjukkan layar akhir dan galat masing-masing.

**Demo balasan dokter.** Di mode mock, halaman dokter dan panel validasi WA di lab punya kotak lipat "Demo:
simulasikan balasan dokter" (SETUJU, SETUJU + catatan, ULANG + alasan, CATATAN, TERIMA, tidak dikenali, dari nomor
lain). Kotak ini memanggil `POST /api/v1/__mock/doctor-reply` yang hanya ada di MSW, dan tidak ikut ke build lain.
Balasan yang disimulasikan disiarkan lewat `BroadcastChannel` ke tab lain di browser yang sama, jadi halaman dokter
dan layar lab yang dibuka berdampingan ikut berubah, **asal kedua tab memakai `?scenario=` yang sama**. Antar
browser atau antar PC tidak tersinkron (data mock ada di memori tiap tab).

| `?scenario=` | Isi |
|---|---|
| `normal` | Tidak ada kasus kritis baru; permintaan validasi berjalan biasa. Halaman dokter tanpa OTP (mode uji coba). |
| `critical` | Satu nilai kritis baru: alarm berbunyi. Tautan dokter berprioritas kritis. |
| `multi_critical` | Tiga nilai kritis baru sekaligus: tampil sebagai antrean. |
| `escalated` | Satu kasus sudah lewat batas waktu tanpa respons dokter: eskalasi ke dokter cadangan. |
| `wa_failed` | Pengiriman WhatsApp gagal untuk satu permintaan: arahan telepon dan kirim ulang. |
| `expired` | Tautan dokter sudah kedaluwarsa. |
| `used` | Tautan dokter sudah dipakai. |
| `revoked` | Tautan dokter dibatalkan laboratorium. |
| `conflict` | Hasil sudah divalidasi dokter lain sebelum dokter ini masuk: `decision.is_self` false, layar "sudah divalidasi dokter lain". |
| `with_otp` | Tautan dokter kritis dengan `otp_required: true`: pembuka, lalu OTP (`123456`), tanpa label uji coba. |
| `otp_wrong` | OTP diwajibkan dan semua kode ditolak; sisa percobaan berkurang sampai habis. |
| `network_error` | Semua endpoint fitur ini gagal jaringan. |
| `waiting_reply` | Kasus kritis, dokter sudah membaca tetapi belum membalas. |
| `replied_approve` | Dokter membalas `SETUJU A7K2`. |
| `replied_approve_note` | Dokter membalas `SETUJU A7K2` dengan catatan. |
| `replied_rerun` | Dokter membalas `ULANG A7K2` dengan alasan. |
| `replied_ack` | Dokter membalas `TERIMA A7K2`: eskalasi berhenti, status "Dokter sudah menerima". |
| `reply_unrecognized` | Dokter membalas "Oke, nanti saya lihat": status "Balasan tidak dikenali". |
| `reply_wrong_number` | Balasan `SETUJU A7K2` datang dari nomor lain: diabaikan, status tetap. |

Di semua skenario, Pasien Contoh 04 sudah disetujui lewat balasan (dengan catatan "Sesuai klinis.") dan Pasien
Contoh 06 sudah diminta ulang (dengan alasan), supaya kolom "Balasan dokter" selalu punya contoh.

`mockServiceWorker.js` tidak ikut ke build produksi (dibuang plugin `buangWorkerMock` di `vite.config.ts`), dan
kode mock tidak masuk bundle produksi.

## Aturan keamanan frontend

- Nama pasien, nomor RM, dan nilai tidak pernah masuk URL, `<title>`, atau `console`.
- Nomor telepon dokter selalu diterima sudah tersamar dari server (`masked_phone`); frontend tidak pernah menerima nomor utuh.
- Halaman dokter: token akses hanya di memori (tidak di localStorage/sessionStorage), keluar otomatis setelah 10
  menit tidak aktif dengan peringatan 1 menit sebelumnya, `credentials: 'omit'`, `cache: 'no-store'`. Rincian di
  bagian "Halaman validasi dokter".
- Semua data di mock dan screenshot fiktif ("Pasien Contoh NN", RM `CONTOH-000N`).

## Kontrak API

Tipe lengkap ada di `src/api/types.ts`; permintaan ke backend beserta contoh, urutan prioritas, dan pertanyaan
terbuka ada di [`../api-requests.md`](../api-requests.md). Semua path berawalan `/api/v1`.

| Endpoint | Dipakai di | Hak akses | Frekuensi |
|---|---|---|---|
| `GET /critical-cases?date=today` | Alarm, banner, daftar nilai kritis | Analis, Koordinator, Admin, Dokter PK | Tiap 15 detik per layar terbuka, juga saat tab di latar |
| `POST /critical-cases/:id/acknowledge` | Tombol "Tangani" di modal alarm (juga pada eskalasi) dan "Tangani dan lapor" di daftar | Analis, Koordinator, Dokter PK (keputusan 21-12-2026) | Per klik |
| `POST /critical-cases/:id/report` | Formulir laporan (modal alarm dan dialog Dokter PK) | Analis, Koordinator, Dokter PK, sama dengan `POST /hasil/{id}/lapor-kritis` | Per simpan |
| `GET /validation-requests?status=pending` | Panel status WhatsApp di lab, termasuk `last_reply_summary` (usulan) | Semua peran lab | Tiap 15 detik selama tab "Perlu validasi" terbuka |
| `GET /validation-requests/:id/wa-logs` | Riwayat WhatsApp: pesan keluar dan balasan masuk (`direction`, `raw_text`, `parsed_command`, `from_masked`, `matched`, `reason`; usulan) | Semua peran lab | Selama laci riwayat terbuka |
| `POST /validation-requests/:id/resend-wa` | Kirim ulang / ke dokter cadangan | **Hanya Analis dan Koordinator**; lainnya 403 | Per klik |
| `GET /validation-requests?order_id=:id` | Panel "Catatan dokter (WhatsApp)" di detail hasil (usulan) | Semua peran lab | Saat detail hasil dibuka |
| `GET /validation-links/:token` (+ `otp_required`, usulan) | Halaman dokter: status tautan dan cara masuk | Publik (token), tanpa cookie | Sekali per pembukaan |
| `POST /validation-links/:token/open` (usulan, 22-12-2026) | Halaman dokter tanpa OTP (tahap uji coba, data dummy) | Publik (token), hanya bila `otp_required` false; backend mencatat setiap pembukaan | Sekali per pembukaan |
| `POST .../otp`, `POST .../otp/verify` | Halaman dokter bila `otp_required` true | Publik (token + OTP), tanpa cookie | Per langkah |
| `GET /validation-requests/:id` (Bearer) | Halaman dokter: hasil + `decision`, `reply_code`, `wa_reply_number`, `doctor_reply`, `notes` (usulan) | `access_token` dari OTP atau `open`, hanya untuk permintaan itu | Tiap 10 detik dan saat dokter kembali ke tab |
| Webhook balasan WhatsApp | Tidak dipanggil frontend | Hanya gateway | – |

`POST /validation-requests/:id/approve` dan `POST .../request-rerun` **dihapus** dari kontrak frontend: keputusan
hanya datang dari balasan WhatsApp. `POST /api/v1/__mock/doctor-reply` hanya ada di mock untuk demo.

## Screenshot

Semua dari mode mock dengan data fiktif. Layar lab 1440x900, halaman dokter 390x844. Endpoint LIS lama (sesi,
order, hasil, peringatan) pada screenshot dijawab stub Playwright berisi data fiktif; endpoint fitur ini dijawab MSW.

**Ukuran.** Semua PNG dikompres tanpa kehilangan kualitas dengan oxipng (`@jsquash/oxipng`, level 4): 95 berkas,
10.162 KB menjadi 7.347 KB. Setiap berkas hanya ditimpa bila piksel hasil dekodenya (RGBA) identik dengan aslinya.
Rekaman GIF/webm tidak disimpan di git.

**Dialog laporan Dokter PK** (keputusan 21-12-2026) belum punya screenshot; perilakunya dibuktikan test
`lab-dokter-pk-lapor.spec.ts`, `CriticalList.test.ts`, dan pemeriksaan axe.

**Warna.** Screenshot tahap 1–4 diambil sebelum perbaikan kontras token di tahap 5 (`--ink-3`, `--critical`,
`--good` sedikit digelapkan; lihat bagian "Test end-to-end dan aksesibilitas (tahap 5)" dan `../../CHANGELOG.md`).
Teks abu-abu, merah, dan hijau di gambar-gambar ini jadi sedikit lebih terang daripada tampilan terbaru. Isi, tata
letak, dan status yang ditunjukkan tetap sama, jadi gambarnya tidak diambil ulang. Pengecualian: 19 screenshot
halaman dokter mode uji coba di `screenshots/tahap-4-uji-coba/` (22-12-2026) sudah memakai warna terbaru dan
dikompres dengan oxipng yang sama.

### Tahap 1: kontrak, klien, mock

| File | Isi | Skenario | Peran |
|---|---|---|---|
| `screenshots/tahap-1/01-01-terminal-typecheck-lulus.png` | Keluaran `npm run typecheck` tanpa galat (salinan teks keluaran, dirender sebagai gambar) | – | – |
| `screenshots/tahap-1/01-02-terminal-vitest-82-tes-lulus.png` | Keluaran `npx vitest run`: 10 file, 82 tes lulus (salinan teks keluaran) | – | – |
| `screenshots/tahap-1/01-03-terminal-build-produksi-tanpa-mock.png` | Keluaran `npm run build` dan isi `dist/` tanpa `mockServiceWorker.js` (salinan teks keluaran, daftar aset dipotong) | – | – |
| `screenshots/tahap-1/01-04-devtools-network-multi-critical-daftar.png` | DevTools Network asli: halaman dengan 3 kasus baru, permintaan `critical-cases` dilayani service worker | `multi_critical` | Analis |
| `screenshots/tahap-1/01-05-devtools-network-multi-critical-respons.png` | DevTools tab Response: isi JSON mock `critical-cases?date=today` | `multi_critical` | Analis |
| `screenshots/tahap-1/01-06-devtools-network-multi-critical-header.png` | DevTools tab Headers: `200 OK (from service worker)`, `application/json` | `multi_critical` | Analis |

Gambar 01-01 sampai 01-03 adalah teks keluaran asli yang disalin ke halaman bergaya terminal lalu dipotret,
bukan tangkapan jendela terminal; keterangan ini juga tertulis di kaki tiap gambar. Gambar 01-04 sampai 01-06
adalah DevTools Chrome sungguhan yang terhubung ke halaman lewat remote debugging.

### Tahap 2: alarm nilai kritis di lab

| File | Isi | Skenario | Peran |
|---|---|---|---|
| `screenshots/tahap-2/02-01-banner-aktifkan-suara-analis.png` | Banner "Aktifkan suara alarm nilai kritis" saat suara belum diizinkan browser | `normal` | Analis |
| `screenshots/tahap-2/02-02-peringatan-kecil-suara-belum-aktif.png` | Setelah "Nanti": banner menyusut jadi peringatan kecil yang tetap tampil | `normal` | Analis |
| `screenshots/tahap-2/02-03-modal-satu-kasus-kritis.png` | Modal alarm satu kasus baru: nilai besar, tag KRITIS, batas kritis, waktu berjalan | `critical` | Analis |
| `screenshots/tahap-2/02-04-modal-antrean-multi-kritis.png` | Modal dengan antrean tiga kasus (chip di atas), ditangani satu per satu | `multi_critical` | Analis |
| `screenshots/tahap-2/02-05-tombol-aktifkan-suara-di-modal.png` | Strip "Suara alarm belum aktif di PC ini" dengan tombol "Aktifkan suara" di dalam modal | `critical` | Analis |
| `screenshots/tahap-2/02-06-formulir-penanganan-kosong.png` | Formulir laporan setelah "Tangani", belum diisi | `critical` | Analis |
| `screenshots/tahap-2/02-07-formulir-tiga-pesan-wajib.png` | Simpan tanpa isian: tiga pesan wajib (tindakan, nama penerima, read-back) | `critical` | Analis |
| `screenshots/tahap-2/02-08-formulir-terisi-lengkap.png` | Formulir terisi lengkap, siap disimpan | `critical` | Analis |
| `screenshots/tahap-2/02-09-bar-laporan-belum-disimpan.png` | Modal diperkecil: bar "1 laporan nilai kritis belum disimpan. Lanjutkan" | `critical` | Analis |
| `screenshots/tahap-2/02-10a-modal-eskalasi-analis.png` | Modal eskalasi: batas lapor terlewat, arahan menelepon Dokter PK | `escalated` | Analis |
| `screenshots/tahap-2/02-10b-daftar-nilai-kritis-eskalasi-teratas.png` | Halaman Nilai kritis: baris eskalasi di urutan teratas dan disorot | `escalated` | Analis |
| `screenshots/tahap-2/02-11-daftar-semua-status-admin.png` | Halaman Nilai kritis dengan kelima status sekaligus | `escalated` + simulasi | Admin |
| `screenshots/tahap-2/02-11a-status-eskalasi.png` | Baris status Eskalasi (ikon + teks + "Batas lewat") | `escalated` | Admin |
| `screenshots/tahap-2/02-11b-status-baru.png` | Baris status Baru | `escalated` + simulasi | Admin |
| `screenshots/tahap-2/02-11c-status-ditangani.png` | Baris status Ditangani | `escalated` + simulasi | Admin |
| `screenshots/tahap-2/02-11d-status-menunggu-validasi-dokter.png` | Baris status Menunggu validasi dokter dengan jam eskalasi | `escalated` | Admin |
| `screenshots/tahap-2/02-11e-status-selesai.png` | Baris status Selesai dengan selisih waktu tiap tahap | `escalated` | Admin |
| `screenshots/tahap-2/02-12a-banner-ringkas-admin.png` | Dashboard Admin: banner ringkas eskalasi dan kasus baru, tanpa modal dan bunyi | `escalated` | Admin |
| `screenshots/tahap-2/02-12b-banner-ringkas-dokter-pk.png` | Dashboard Dokter PK: banner ringkas yang sama | `escalated` | Dokter PK |
| `screenshots/tahap-2/02-13-pemantauan-nilai-kritis-terputus.png` | Peringatan "Pemantauan nilai kritis terputus" saat API gagal | `network_error` | Analis |
| `screenshots/tahap-2/02-14a-flag-mati-halaman-hasil-tanpa-alarm.png` | Flag mati (dev biasa): halaman Hasil tanpa alarm, banner suara, atau menu Nilai kritis | – (flag mati) | Analis |
| `screenshots/tahap-2/02-14b-flag-mati-dialog-lapor-kritis-lama.png` | Flag mati: dialog lapor kritis lama tetap dipakai | – (flag mati) | Analis |
| 02-15 alur lengkap kasus sampai simpan (GIF dan webm) | Alur lengkap ±16 detik: simulasi kasus baru, modal, Tangani, isi formulir, simpan, toast sukses, daftar diperbarui. **Rekaman tersedia di GitHub Release v0.x (menyusul).** | `normal` + simulasi | Analis |

Rekaman 02-15 dirakit dari tangkapan layar berkala (±8 frame/detik) dengan ffmpeg, bukan perekam video
browser. Bunyi alarm tidak ikut terekam; uji bunyi dilakukan langsung di PC lab. Rekaman (GIF dan webm) tidak
disimpan di git karena ukurannya; salinan lokal ada di `screenshots/_rekaman/` (diabaikan git).

### Tahap 3: status WhatsApp di layar lab

Semua di `/hasil?tahap=validasi`. Daftar order lama di bawah panel dijawab stub Playwright dengan order fiktif yang
sama dengan permintaan WA (satu jalur data).

| File | Isi | Skenario | Peran |
|---|---|---|---|
| `screenshots/tahap-3/03-01-daftar-validasi-wa-semua-status.png` | Halaman penuh: panel WA dengan ketujuh status, Gagal paling atas, lalu daftar order menunggu validasi | `wa_failed` | Analis |
| `screenshots/tahap-3/03-02-panel-validasi-wa-lengkap.png` | Panel WA saja, seluruh baris | `wa_failed` | Analis |
| `screenshots/tahap-3/03-03-baris-gagal-arahan-telepon-dan-tombol.png` | Baris Gagal disorot: arahan telepon, "Kirim ulang", "Kirim ke dokter cadangan" | `wa_failed` | Analis |
| `screenshots/tahap-3/03-04a-status-menunggu-dikirim.png` | Baris status Menunggu dikirim | `wa_failed` | Analis |
| `screenshots/tahap-3/03-04b-status-terkirim.png` | Baris status Terkirim | `wa_failed` | Analis |
| `screenshots/tahap-3/03-04c-status-dibaca.png` | Baris status Dibaca | `wa_failed` | Analis |
| `screenshots/tahap-3/03-04d-status-gagal.png` | Baris status Gagal (tanpa baris arahan) | `wa_failed` | Analis |
| `screenshots/tahap-3/03-04e-status-disetujui.png` | Baris status Disetujui | `wa_failed` | Analis |
| `screenshots/tahap-3/03-04f-status-diminta-ulang.png` | Baris status Diminta ulang | `wa_failed` | Analis |
| `screenshots/tahap-3/03-04g-status-kedaluwarsa.png` | Baris status Kedaluwarsa | `wa_failed` | Analis |
| `screenshots/tahap-3/03-05-riwayat-baris-gagal.png` | Drawer riwayat baris Gagal: arahan + tombol kirim ulang, kiriman gagal dengan pesan gateway | `wa_failed` | Analis |
| `screenshots/tahap-3/03-06-riwayat-baris-disetujui.png` | Drawer riwayat baris Disetujui: Terkirim, Dibaca, Disetujui | `wa_failed` | Analis |
| `screenshots/tahap-3/03-07-kirim-ulang-sedang-mengirim.png` | Tombol "Kirim ulang" sedang memuat, tombol lain nonaktif | `wa_failed` | Analis |
| `screenshots/tahap-3/03-08-setelah-kirim-ulang-status-terkirim.png` | Setelah kirim ulang: toast sukses, baris kini Terkirim dan pindah urutan | `wa_failed` | Analis |
| `screenshots/tahap-3/03-09-riwayat-dikirim-ulang-oleh-petugas.png` | Riwayat setelah kirim ulang: "Dikirim ulang oleh Analis Contoh" di atas kiriman gagal | `wa_failed` | Analis |
| `screenshots/tahap-3/03-10-setelah-kirim-ke-dokter-cadangan.png` | Setelah "Kirim ke dokter cadangan": dokter tujuan berganti ke dr. Contoh Cadangan, toast sukses | `wa_failed` | Analis |
| `screenshots/tahap-3/03-11-eskalasi-batas-lewat-dokter-cadangan.png` | Eskalasi: "Batas lewat", sudah dikirim otomatis ke dokter cadangan (modal eskalasi sudah ditangani) | `escalated` | Analis |
| `screenshots/tahap-3/03-12-riwayat-eskalasi-otomatis-ke-cadangan.png` | Riwayat eskalasi: kiriman otomatis ke dokter jaga lalu ke dokter cadangan | `escalated` | Analis |
| `screenshots/tahap-3/03-13-permintaan-kritis-baru-tag-kritis.png` | Beberapa permintaan kritis baru dengan tag KRITIS | `multi_critical` | Admin (tanpa modal alarm) |
| `screenshots/tahap-3/03-14-status-whatsapp-gagal-dimuat.png` | Galat jaringan: "Status WhatsApp gagal dimuat", tanpa angka ringkasan | `network_error` | Analis |
| `screenshots/tahap-3/03-15a-panel-validasi-wa-dokter-pk-tanpa-tombol-kirim.png` | Panel dilihat Dokter PK: arahan telepon tetap ada, tombol kirim ulang tidak ada | `wa_failed` | Dokter PK |
| `screenshots/tahap-3/03-15b-panel-validasi-wa-admin-tanpa-tombol-kirim.png` | Panel dilihat Admin: arahan telepon tetap ada, tombol kirim ulang tidak ada | `wa_failed` | Admin |
| `screenshots/tahap-3/03-15c-riwayat-gagal-dokter-pk-tanpa-tombol-kirim.png` | Drawer riwayat baris Gagal dilihat Dokter PK: arahan telepon tanpa tombol kirim ulang | `wa_failed` | Dokter PK |
| `screenshots/tahap-3/03-16-daftar-kosong.png` | Tidak ada permintaan validasi lewat WhatsApp | – (stub, lihat catatan) | Analis |
| `screenshots/tahap-3/03-17-kirim-ulang-gagal-tetap-telepon.png` | Kirim ulang gagal (gateway 502): pesan galat tetap mengarahkan ke telepon | – (stub, lihat catatan) | Analis |
| `screenshots/tahap-3/03-18-flag-mati-tanpa-panel-whatsapp.png` | Flag mati: tab Perlu validasi tanpa panel WhatsApp, tampilan lama | – (flag mati) | Analis |
| `screenshots/tahap-3/03-19-nilai-kritis-badge-status-whatsapp.png` | Halaman Nilai kritis dengan badge status WhatsApp (hanya baca) di kolom Validasi dokter | `wa_failed` | Admin |
| `screenshots/tahap-3/03-19a-nilai-kritis-badge-status-whatsapp-tabel.png` | Potongan tabel: badge Gagal, Dibaca, dan Disetujui per kasus | `wa_failed` | Admin |

Semua screenshot panel tahap 3 diambil ulang setelah perubahan tahap 4, jadi menampilkan kolom "Balasan dokter" dan
riwayat dengan balasan masuk. Panel di mode mock juga menampilkan kotak "Demo: simulasikan balasan dokter" (hanya
mode mock). Berkas lama `03-15a-panel-validasi-wa-dokter-pk.png` dan `03-15b-panel-validasi-wa-admin.png` (masih
menampilkan tombol kirim ulang untuk Dokter PK dan Admin) sudah dihapus.

### Tahap 4: halaman validasi dokter dan balasan WhatsApp

Halaman dokter di `/validasi/tautan-contoh?scenario=…`, viewport HP 390x844 (dipotret @2x, berkas 780x1688). Peran:
dokter yang dituju lewat WhatsApp (tanpa login LIS). OTP benar di mock: `123456`. Layar lab (04-30 ke atas)
1440x900.

Layar halaman dokter dibagi dua folder sesuai mode masuk:

- `screenshots/tahap-4/`: pembuka dan OTP (04-01 sampai 04-07), **dipakai bila `otp_required` = true**; gagal
  jaringan (04-21, sama di kedua mode karena tautan belum termuat); dan layar lab (04-30 ke atas).
- `screenshots/tahap-4-uji-coba/`: hasil, status, panel balasan, dan layar akhir dalam **mode uji coba tanpa OTP**
  (22-12-2026), dengan label "Mode uji coba" di kop. Lihat tabel "Tahap 4, mode uji coba" di bawah.

04-01 sampai 04-07 diambil sebelum mode uji coba dan tampilannya tidak berubah. Sekarang direproduksi dengan
skenario `with_otp` atau `otp_wrong`. 04-01 (pembuka prioritas normal) diambil dengan skenario `normal` sebelum
22-12-2026; mock sekarang tidak punya skenario OTP berprioritas normal.

| File | Isi | Skenario | Peran |
|---|---|---|---|
| `screenshots/tahap-4/04-01-pembuka-normal.png` | Dipakai bila `otp_required` = true. Pembuka tanpa data pasien: judul, arahan OTP, tombol "Kirim kode OTP", jam berlaku tautan | `normal` (sebelum 22-12-2026) | Dokter |
| `screenshots/tahap-4/04-02-pembuka-kritis.png` | Dipakai bila `otp_required` = true. Pembuka dengan label NILAI KRITIS | `with_otp` | Dokter |
| `screenshots/tahap-4/04-03-otp-kosong.png` | Dipakai bila `otp_required` = true. Isian OTP kosong, nomor tersamar, hitung mundur kirim ulang 1:00 | `with_otp` | Dokter |
| `screenshots/tahap-4/04-04-otp-salah-sisa-percobaan.png` | Dipakai bila `otp_required` = true. Kode salah: "Kode OTP salah. Sisa 2 percobaan.", isian dikosongkan | `otp_wrong` | Dokter |
| `screenshots/tahap-4/04-05-otp-hitung-mundur-kirim-ulang.png` | Dipakai bila `otp_required` = true. Hitung mundur kirim ulang berjalan (0:42) | `with_otp` | Dokter |
| `screenshots/tahap-4/04-06-otp-kirim-ulang-tersedia.png` | Dipakai bila `otp_required` = true. Hitung mundur selesai: tombol "Kirim ulang kode" | `with_otp` | Dokter |
| `screenshots/tahap-4/04-07-otp-percobaan-habis.png` | Dipakai bila `otp_required` = true. Percobaan habis: isian dan Verifikasi nonaktif, arahan minta kode baru | `otp_wrong` | Dokter |
| `screenshots/tahap-4/04-21-gagal-jaringan.png` | Gagal jaringan dengan tombol "Coba lagi" (kedua mode) | `network_error` | Dokter |
| 04-24 alur buka tautan sampai disetujui (GIF dan webm) | Alur ±24 detik, direkam sebelum mode uji coba (masih dengan OTP): pembuka, kirim OTP, ketik kode, periksa hasil, gulir ke panel, "Setujui lewat WhatsApp", status berubah menjadi Disetujui. **Tidak di git** (folder `_rekaman/` diabaikan); **rekaman tersedia di GitHub Release v0.x (menyusul).** | `waiting_reply` (sebelum 22-12-2026) | Dokter |
| `screenshots/tahap-4/04-30-lab-kolom-balasan-dan-tidak-dikenali.png` | Panel validasi WA: kolom "Balasan dokter" (SETUJU + catatan, ULANG + alasan, Belum membalas) dan baris kuning "Balasan tidak dikenali" dengan teks balasan dan arahan telepon | `reply_unrecognized` | Analis |
| `screenshots/tahap-4/04-30a-lab-panel-validasi-wa-utuh.png` | Panel validasi WA saja, utuh | `reply_unrecognized` | Analis |
| `screenshots/tahap-4/04-31-lab-status-dokter-sudah-menerima.png` | Baris status "Dokter sudah menerima" (TERIMA), eskalasi berhenti | `replied_ack` | Koordinator |
| `screenshots/tahap-4/04-32-lab-riwayat-balasan-setuju-diterapkan.png` | Drawer riwayat: ringkasan Balasan dokter dan baris "Balasan masuk" SETUJU yang diterapkan | `replied_ack` | Koordinator |
| `screenshots/tahap-4/04-33-lab-riwayat-balasan-tidak-dikenali.png` | Drawer riwayat: arahan kuning, balasan masuk "Oke, nanti saya lihat" terbaca Tidak dikenali | `reply_unrecognized` | Analis |
| `screenshots/tahap-4/04-34-lab-riwayat-nomor-tidak-dikenal-diabaikan.png` | Drawer riwayat: balasan dari 0857-****-1234 "Balasan dari nomor tidak dikenal – diabaikan", status tetap Dibaca | `reply_wrong_number` | Analis |
| `screenshots/tahap-4/04-35-nilai-kritis-badge-balasan-tidak-dikenali.png` | Halaman Nilai kritis: badge "Balasan tidak dikenali" di kolom Validasi dokter | `reply_unrecognized` | Admin |
| `screenshots/tahap-4/04-35a-nilai-kritis-badge-dokter-sudah-menerima.png` | Halaman Nilai kritis: badge "Dokter sudah menerima" | `replied_ack` | Admin |
| `screenshots/tahap-4/04-36-detail-hasil-catatan-dokter-whatsapp.png` | Detail hasil order: panel "Catatan dokter (WhatsApp)" dengan keputusan dan catatan | `normal` | Dokter PK |
| `screenshots/tahap-4/04-37-lab-demo-simulasi-balasan-hanya-mock.png` | Kotak demo "Simulasikan balasan dokter" di panel lab, dengan pilihan permintaan (hanya mode mock) | `waiting_reply` | Analis |

04-05 dan 04-06 (juga 04-22 dan 04-23 di `tahap-4-uji-coba/`) memakai jam tiruan Playwright (`page.clock`) untuk memajukan waktu; kodenya sama
dengan pemakaian nyata. Rekaman 04-24 (tidak di git, lihat catatan 02-15) dirakit dari tangkapan layar berkala (±10 frame/detik) dengan ffmpeg, pada
viewport 390x844 @1x. Rekaman tidak menampilkan WhatsApp: tab `wa.me` yang terbuka dibatalkan dan ditutup, lalu
balasan `SETUJU A7K2` dikirim ke mock (setara dokter menekan Kirim di WhatsApp). Halaman berubah sendiri pada
pembaruan 10 detik berikutnya; jeda menunggu yang diam dipotong dari rekaman. Detail hasil (04-36) dan daftar
order di bawah panel lab dijawab stub Playwright dengan order fiktif 91NN pasangan permintaan WA.

### Tahap 4, mode uji coba tanpa OTP (22-12-2026)

Folder `screenshots/tahap-4-uji-coba/`. Diambil 22-12-2026 dari server mock dengan `otp_required: false` (bawaan
semua skenario): hasil langsung terbuka tanpa OTP, kop menampilkan label "Mode uji coba". Viewport 390x844 @2x,
warna token terbaru, dikompres oxipng. Nomor berkas mengikuti layar padanannya di tahap 4. Versi lama layar-layar
ini (setelah OTP, tanpa label) tidak disimpan lagi; tampilannya sama kecuali label dan tombol "Masuk lagi" di 04-23.

| File | Isi | Skenario | Peran |
|---|---|---|---|
| `screenshots/tahap-4-uji-coba/04-08-hasil-atas-menunggu-balasan.png` | Label "Mode uji coba" di kop, status "Menunggu balasan Anda" di atas, identitas, tabel hasil dengan baris KRITIS dan riwayat 3 hasil terakhir | `waiting_reply` | Dokter |
| `screenshots/tahap-4-uji-coba/04-09-hasil-bawah-analis-dan-tindakan.png` | Bagian bawah hasil: validasi analis dan tindakan nilai kritis (penerima, jam, read-back) | `waiting_reply` | Dokter |
| `screenshots/tahap-4-uji-coba/04-10-panel-balas-whatsapp.png` | Panel "Balas lewat WhatsApp": kode A7K2, Salin kode, tiga tombol WhatsApp, ringkasan format | `waiting_reply` | Dokter |
| `screenshots/tahap-4-uji-coba/04-10a-panel-balas-whatsapp-utuh.png` | Panel balas WhatsApp saja, utuh | `waiting_reply` | Dokter |
| `screenshots/tahap-4-uji-coba/04-11-status-menunggu-balasan.png` | Status: Menunggu balasan Anda (kuning, ikon jam pasir) | `waiting_reply` | Dokter |
| `screenshots/tahap-4-uji-coba/04-12-status-disetujui.png` | Status: Disetujui pukul HH.MM (hijau) | `replied_approve` | Dokter |
| `screenshots/tahap-4-uji-coba/04-13-status-disetujui-dengan-catatan.png` | Status: Disetujui dengan catatan, dan catatan di daftar catatan | `replied_approve_note` | Dokter |
| `screenshots/tahap-4-uji-coba/04-13a-panel-setelah-diputuskan.png` | Panel setelah keputusan: tombol Setujui/Minta ulang hilang, "Tambah catatan" tetap | `replied_approve_note` | Dokter |
| `screenshots/tahap-4-uji-coba/04-14-status-diminta-ulang.png` | Status: Diminta ulang pukul HH.MM dengan alasan | `replied_rerun` | Dokter |
| `screenshots/tahap-4-uji-coba/04-15-status-konfirmasi-diterima.png` | Status: Konfirmasi diterima (TERIMA), keputusan masih ditunggu | `replied_ack` | Dokter |
| `screenshots/tahap-4-uji-coba/04-16-status-balasan-tidak-dikenali.png` | Status: Balasan tidak dikenali, dengan teks balasan dokter | `reply_unrecognized` | Dokter |
| `screenshots/tahap-4-uji-coba/04-17-tautan-kedaluwarsa.png` | Tautan sudah kedaluwarsa | `expired` | Dokter |
| `screenshots/tahap-4-uji-coba/04-18-tautan-sudah-dipakai.png` | Tautan sudah dipakai | `used` | Dokter |
| `screenshots/tahap-4-uji-coba/04-19-tautan-dibatalkan.png` | Tautan dibatalkan laboratorium | `revoked` | Dokter |
| `screenshots/tahap-4-uji-coba/04-20-sudah-divalidasi-dokter-lain.png` | Langsung setelah tautan dibuka: sudah divalidasi dr. Contoh Lain beserta jamnya, tanpa data pasien | `conflict` | Dokter |
| `screenshots/tahap-4-uji-coba/04-22-peringatan-logout-otomatis.png` | Peringatan setelah 9 menit tanpa aktivitas: hitung mundur keluar dan tombol "Tetap masuk" | `waiting_reply` | Dokter |
| `screenshots/tahap-4-uji-coba/04-23-keluar-otomatis.png` | Setelah 10 menit: keluar otomatis, data pasien dibuang, tombol "Buka lagi" (bila `otp_required` = true tombolnya "Masuk lagi" dengan OTP baru) | `waiting_reply` | Dokter |
| `screenshots/tahap-4-uji-coba/04-25-kode-tersalin.png` | Setelah "Salin kode": tombol berubah menjadi "Tersalin" | `waiting_reply` | Dokter |
| `screenshots/tahap-4-uji-coba/04-26-demo-simulasi-balasan-hanya-mock.png` | Kotak demo "Simulasikan balasan dokter" terbuka di halaman dokter (hanya mode mock) | `waiting_reply` | Dokter |

04-22 dan 04-23 memakai jam tiruan Playwright (`page.clock`). Skrip Playwright menulis PNG langsung ke folder
screenshot (pengecualian yang diizinkan khusus untuk `frontend/docs/screenshots/`).

03-16 dan 03-17 tidak tersedia di skenario MSW. Keduanya diambil dari dev server biasa dengan
`VITE_FITUR_KRITIS_WA=true` (bukan mode mock), dan respons `/validation-requests` serta `resend-wa` dijawab stub
Playwright (daftar kosong; 502 "Gateway WhatsApp tidak merespons.").

## Test end-to-end dan aksesibilitas (tahap 5)

```bash
cd frontend
npm run test:e2e        # playwright test -c playwright.kritis-wa.config.ts
```

- Tidak butuh backend dan tidak menyentuh database. Endpoint fitur ini dijawab MSW (mode mock). Endpoint LIS lama
  (sesi `/auth/saya`, peringatan, daftar hasil, order) dijawab stub Playwright di `e2e/kritis-wa/lis.ts`; endpoint
  lama lain dijawab 404, bukan diteruskan ke backend.
- Playwright menyalakan sendiri dua server Vite di port terpisah: **5190** mode mock (flag menyala) untuk hampir
  semua test, dan **5191** mode development dengan `VITE_FITUR_KRITIS_WA=false` untuk `flag-mati.spec.ts`.
  `--bypass-lock` diperlukan karena Vite 8 menolak dua dev server untuk proyek yang sama.
- Browser: Google Chrome yang terpasang (`channel: 'chrome'`; ganti lewat `PW_CHANNEL`). Viewport lab 1440x900;
  halaman dokter 390x844 dengan sentuh (`HP` di `lis.ts`). Zona waktu Asia/Jakarta, bahasa id-ID.
- Setiap test gagal bila halaman melempar galat JavaScript (fixture `galatHalaman`).
- Tab `wa.me` dicegat lewat `context.route` dan dibatalkan: URL-nya diperiksa, WhatsApp tidak pernah dibuka.
- Waktu tidak aktif 9–10 menit dimajukan dengan jam palsu Playwright (`page.clock`), tanpa menunggu sungguhan.
- Config e2e full-stack lama (`playwright.config.ts`, `e2e/alur-lengkap.spec.ts`, butuh backend dan database
  `lis_test`) tidak berubah, kecuali satu baris `testIgnore: 'kritis-wa/**'` supaya tidak ikut menjalankan spec ini.
- `npm run typecheck` sekarang ikut memeriksa `e2e/kritis-wa/` dan config-nya lewat `tsconfig.e2e.json`.

### Daftar test (45)

| Berkas | Test | Yang dibuktikan |
|---|---|---|
| `lab-nilai-kritis.spec.ts` | nilai kritis masuk sampai laporan tersimpan | `multi_critical` sebagai Analis: modal "Nilai kritis baru" dengan antrean 3 kasus (tertua di depan, status di daftar "Baru"). "Tangani" tiga kali: tiap butir menjadi "Belum dilaporkan", status di daftar menjadi "Ditangani". Formulir untuk Pasien Contoh 03: centang Lapor DPJP, isi penerima dan jabatan, simpan **tanpa read-back** → "Laporan belum bisa disimpan…" dan "Minta penerima mengulang nilainya…", kasus tetap terbuka. Centang read-back, simpan → toast "Laporan nilai kritis disimpan…", status di daftar menjadi **Menunggu validasi dokter**, formulir berikutnya (Pasien Contoh 04) terbuka. "Perkecil dan lanjutkan nanti" → bar "2 laporan nilai kritis belum disimpan" → "Lanjutkan" membuka modal lagi. |
| | modal tidak bisa ditutup dengan Esc selama ada kasus baru | Esc dan klik di luar tidak menutup modal; "Perkecil" tidak ada selama alarm berbunyi. |
| `lab-dokter-pk-lapor.spec.ts` | Dokter PK menangani dan melapor dari daftar tanpa alarm | `critical` sebagai Dokter PK: tidak ada modal alarm dan tidak ada banner suara. "Tangani dan lapor" pada Pasien Contoh 03 membuka dialog "Catat laporan nilai kritis". Simpan tanpa read-back ditolak; dengan read-back → toast "Laporan nilai kritis disimpan…", status di daftar menjadi **Menunggu validasi dokter**. |
| | dialog bisa ditutup dan dibuka lagi tanpa kehilangan status | Esc menutup dialog, status tetap **Ditangani**, tombol berganti menjadi "Isi laporan" dan membuka dialog lagi. |
| `lab-status-wa.spec.ts` | ANALIS / KOORDINATOR: gagal kirim, arahan telepon, lalu kirim ulang (2 test) | `wa_failed`: baris 7010 status Gagal di urutan teratas, arahan "WhatsApp gagal terkirim. Hubungi dokter lewat telepon.", "Kirim ulang" → toast, status menjadi Terkirim, baris merah hilang; riwayat mencatat "Dikirim ulang oleh Analis Contoh". |
| | ANALIS: kirim ke dokter cadangan mengganti dokter tujuan | Dokter tujuan berganti ke dr. Contoh Cadangan, status Terkirim. |
| | DOKTER_PK / ADMIN: arahan telepon tampil, tombol kirim ulang tidak ada (2 test) | Arahan dan pesan galat gateway tampil, tetapi "Kirim ulang" dan "Kirim ke dokter cadangan" tidak ada di DOM, baik di panel maupun di laci riwayat. |
| `dokter.spec.ts` | tanpa OTP: hasil langsung tampil, setujui lewat WhatsApp, status Disetujui | `waiting_reply` (`otp_required` false): tanpa pembuka dan tanpa isian OTP, hasil langsung tampil dengan label "Mode uji coba", status "Menunggu balasan Anda", kode A7K2. Tautan "Setujui lewat WhatsApp" = `https://wa.me/6281100000000?text=SETUJU%20A7K2%20` (juga "Minta ulang" = `ULANG%20A7K2%20`), `target=_blank`, `rel=noopener`; klik membuka tab yang dicegat dengan URL tepat itu, status tidak berubah. Simulasi balasan SETUJU → "Disetujui pukul HH.MM", tombol Setujui hilang, "Tambah catatan" tetap. |
| | dengan OTP (with_otp): pembuka tanpa data pasien, OTP salah lalu benar, tanpa label uji coba | Pembuka tanpa data pasien dan tanpa label. OTP `000000` → "Kode OTP salah. Sisa 2 percobaan.", isian dikosongkan, data pasien belum tampil. OTP `123456` → hasil, status "Menunggu balasan Anda", tetap tanpa label. |
| | tautan kedaluwarsa | Layar "Tautan sudah kedaluwarsa", tanpa tombol OTP. |
| | hasil sudah divalidasi dokter lain | `conflict`: langsung setelah tautan dibuka tampil "Hasil sudah divalidasi dokter lain" dengan "Diputuskan oleh dr. Contoh Lain, Sp.PK pukul HH.MM", tanpa data pasien dan tanpa tombol balasan. |
| | keluar otomatis setelah 10 menit tanpa aktivitas (jam palsu) | Menit 9: peringatan dengan hitung mundur dan "Tetap masuk"; menekannya menghapus peringatan. Tanpa aktivitas lagi: peringatan muncul lagi, lalu "Anda keluar otomatis", data pasien (nama, Kalium) hilang dari layar, tidak ada kata "OTP"; "Buka lagi" membuka ulang hasil. |
| `balasan.spec.ts` | halaman dokter: balasan tidak dikenali (1) | Status "Balasan tidak dikenali, silakan kirim ulang sesuai format" dengan teks balasan; tombol Setujui tetap ada; SETUJU sesudahnya tetap diterima. |
| | halaman dokter: balasan dari nomor lain diabaikan (1), skenario `reply_wrong_number` (1) | Status tetap "Menunggu balasan Anda". |
| | layar lab: tidak dikenali, nomor lain, simulasi di lab (3) | Baris 7001 kuning dengan arahan dan teks balasan; balasan dari nomor lain: status tetap Dibaca, kolom "Belum membalas", riwayat mencatat 0857-****-1234 "Balasan dari nomor tidak dikenal – diabaikan"; simulasi dari kotak demo lab memberi hasil yang sama, dan tidak pernah menjadi Disetujui. |
| `flag-mati.spec.ts` | flag mati (4) | Server 5191: halaman Hasil (tab Perlu validasi) tanpa panel WA, tanpa banner suara, tanpa menu "Nilai kritis", tanpa modal, dan **tanpa satu pun panggilan** ke `/critical-cases`, `/validation-*`, atau `/__mock` (juga setelah pindah tab). `/nilai-kritis` dialihkan. `/validasi/tautan-contoh` tanpa sesi → `/masuk` tanpa layar OTP dan tanpa panggilan API; dengan sesi → dialihkan ke halaman awal. |
| | kontrol: flag menyala (2) | Pemeriksaan yang sama di server mock 5190 menemukan panel, banner, menu, dan panggilan API; `/validasi/tautan-contoh` menampilkan hasil dengan label "Mode uji coba", dan `?scenario=with_otp` menampilkan layar OTP. Ini membuktikan selektor di test flag mati memang akan menemukan fiturnya bila ada. |
| `a11y.spec.ts` | 17 test, 24 layar | Lihat "Aksesibilitas" di bawah. |
| `reduced-motion.spec.ts` | dengan reduce (1), tanpa reduce sebagai pembanding (1) | Lihat "Reduced motion" di bawah. |

**Hasil tahap 5 (21-12-2026, sebelum dialog Dokter PK):** `npm run test:e2e` **41/41 lulus** (±1,6 menit, 3
worker). `npm run typecheck` lulus (termasuk `e2e/kritis-wa/`), `npx vitest run` 130/130 lulus (16 file), `npm run
build` sukses. Hasil terbaru ada di "Hasil test akhir".

Catatan status: setelah "Tangani" kasus berstatus **Ditangani**; setelah laporan disimpan statusnya **Menunggu
validasi dokter** (permintaan WA ke dokter PK dibuat), bukan tetap "Ditangani". Test (a) memeriksa keduanya.

Peringatan yang muncul di log server Vite selama test dan tidak menggagalkan test: `ResizeObserver loop completed
with undelivered notifications` (dari komponen Naive UI saat modal/laci berubah ukuran, tidak berdampak), dan
`[VUE_ROUTER_R0100] Discarded invalid param(s) "rest"` saat route yang tidak ada (`/validasi/…` dengan flag mati)
dialihkan oleh route tangkap-semua yang sudah ada.

Tidak diuji otomatis: bunyi alarm (kebijakan autoplay browser; diuji langsung di PC lab), sinkronisasi antar-tab
lewat `BroadcastChannel`, dan jeda polling 15 detik (test memakai pembaruan langsung setelah aksi).

### Aksesibilitas

`@axe-core/playwright` dengan aturan WCAG 2.0/2.1 level A dan AA (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`).
Target: tidak ada pelanggaran berdampak *serious* atau *critical*. Di layar lab pemeriksaan dibatasi ke bagian fitur
ini; halaman dokter diperiksa utuh. Temuan *moderate*/*minor* dicetak ke output test tanpa menggagalkannya; hasil
lengkap dilampirkan ke laporan test sebagai JSON.

Layar yang diperiksa:
- Lab: modal nilai kritis (antrean, berbunyi), formulir penanganan kosong, formulir dengan galat, daftar nilai
  kritis hari ini dan banner suara, panel WA (`wa_failed`, `reply_unrecognized`, `replied_rerun`), laci riwayat
  WhatsApp, dialog laporan Dokter PK (kosong dan dengan galat).
- Dokter: pembuka, OTP, OTP salah (skenario `with_otp`), hasil menunggu (dengan label "Mode uji coba"), tidak dikenali, disetujui (dengan catatan), diminta ulang,
  kedaluwarsa, sudah dipakai, dibatalkan, gagal jaringan, sudah divalidasi dokter lain, peringatan tidak aktif,
  keluar otomatis.

**Temuan dan perbaikan.** Run pertama menemukan pelanggaran *serious* di 11 dari 16 test, semuanya `color-contrast`.
Ketiganya berasal dari token warna global di `src/styles/tokens.css`, bukan dari struktur atau ARIA:

| Token | Lama → baru | Rasio lama | Rasio baru (terendah) |
|---|---|---|---|
| `--ink-3` (teks abu-abu) | `#75837f` → `#606d6a` | 3,43–3,96:1 | 4,68:1 |
| `--critical` (teks merah; latar teks putih) | `#dc3c3d` → `#c93334` | 3,83–4,41:1; putih di atasnya 4,41:1 | 4,55:1; putih di atasnya 5,24:1 |
| `--good` (teks hijau) | `#0a8f1f` → `#087a1a` | 3,67–4,23:1 | 4,78:1 |

Perubahan ini global (semua halaman LIS), jadi dibuat sebagai commit terpisah `fix(a11y): naikkan kontras token
ink-3, critical, good` dan dicatat di `../../CHANGELOG.md`, dengan perbandingan sebelum/sesudah di
`../screenshots/a11y-token/`. Warna denyut modal (`CriticalModal.vue`) ikut disesuaikan ke merah baru. Setelah
perbaikan: **0 pelanggaran serious/critical dan 0 temuan moderate/minor** di 22 layar.

Dialog laporan Dokter PK (tahap 6) awalnya memakai kartu bawaan Naive UI yang tidak punya nama aksesibel dan
tombol tutup berlabel bahasa Inggris. Dialog itu dibuat ulang dengan `role="dialog"`, `aria-labelledby` ke judulnya,
dan tombol "Tutup"; dua layarnya kini ikut diperiksa (total 24 layar, 0 temuan).

Batas pemeriksaan ini: axe hanya menguji aturan yang bisa diperiksa mesin (sekitar sepertiga kriteria WCAG). Aturan
*best practice* axe di luar tag WCAG (misalnya landmark) tidak dijalankan. Uji dengan pembaca layar dan navigasi
keyboard penuh belum dilakukan; langkahnya ada di "Checklist uji manual".

### Reduced motion

`reduced-motion.spec.ts` dengan `prefers-reduced-motion: reduce` dan skenario `critical`:
- Modal tetap muncul dengan judul "Nilai kritis baru", label KRITIS, dan tombol "Tangani".
- Alarm visual tetap jelas tanpa kedipan: panel tetap berkelas `berbunyi`, tetapi `animation-name` = `none`;
  garis merah tetap tebal (atas 10px, sisi 3px, warna `--critical`).
- Tidak ada animasi yang berjalan di halaman (`document.getAnimations()` kosong): denyut dan transisi modal
  sama-sama mati.

Pembanding tanpa reduce membuktikan denyutnya memang ada (`animation-name` berisi `denyut`). Aturannya ada di
`tokens.css` (`@media (prefers-reduced-motion: reduce)` mematikan semua animasi dan transisi).

## Hasil test dan yang belum dikerjakan

Hasil tahap 5 ada di bagian sebelumnya. Catatan tahap 4 di bawah dipertahankan sebagai riwayat.

Per 21-12-2026 (setelah perubahan tahap 4 ke balasan WhatsApp): `npm run typecheck` lulus, `npx vitest run`
130/130 lulus (16 file), `npm run build` sukses. `dist/` berisi `index.html` dan `validasi.html` (judul dan Open
Graph umum), tanpa `mockServiceWorker.js`, tanpa kode mock, dan tanpa komponen demo `SimulasiBalasan`. Selama flag
mati, route `/validasi/:token` dan `/nilai-kritis` tidak terdaftar.

Test yang ditambah atau diubah untuk balasan WhatsApp:
- `features/validation/balasan.test.ts`: teks per perintah, tautan `wa.me`, nomor dibersihkan, teks ter-encode.
- `features/validation/doctor/alur.test.ts`: `akhirDariKeputusan` (dokter lain vs diri sendiri) dan
  `statusBalasan` untuk tiap perintah.
- `views/ValidasiDokterView.test.ts` (baru, komponen + MSW): tombol membentuk URL `wa.me` yang benar dan tidak ada
  tombol keputusan; status berubah menjadi Disetujui pada pembaruan 10 detik berikutnya setelah balasan masuk;
  balasan tidak dikenali; balasan dari nomor lain tidak mengubah status; layar "sudah divalidasi dokter lain".
- `features/validation/lab/PendingValidationList.test.ts`: kolom "Balasan dokter"; "Balasan tidak dikenali"
  tampil dengan teks dan arahan, tanpa tombol setujui, untuk Analis, Koordinator, dan Dokter PK; balasan dari
  nomor lain tidak mengubah status dan riwayat menandainya diabaikan.
- `mocks/mocks.test.ts`: test setujui/409/422 lama dihapus; diganti detail dengan `decision`, `reply_code`,
  `wa_reply_number`; SETUJU dengan catatan; ULANG tanpa alasan; konflik `is_self` false; nomor lain; TERIMA
  menghentikan eskalasi; balasan kedua diabaikan; `order_id`; endpoint demo.

Ditambah di tahap 6 untuk keputusan peran lapor (21-12-2026):
- `features/critical/CriticalList.test.ts` (baru, 6 test, komponen + MSW): Dokter PK melihat "Tangani dan lapor",
  klik memanggil `acknowledge` lalu membuka dialog (tanpa modal alarm), kasus yang sudah dilaporkan atau selesai
  tidak punya tombol; simpan tanpa read-back tidak memanggil `report`; tutup lalu "Isi laporan" tidak memanggil
  `acknowledge` lagi; Admin, Analis, dan Koordinator tidak melihat tombol ini (Analis dan Koordinator tetap lewat
  modal alarm). Simpan lengkap sampai status Menunggu validasi dokter dibuktikan di `lab-dokter-pk-lapor.spec.ts`.

Test alarm dan formulir lab ditambahkan di tahap 5 sebagai test end-to-end (lihat bagian tahap 5). Hasil run
terakhir (tahap 6) ada di bagian "Hasil test akhir" di bawah.

Temuan kecil saat mengambil bukti tahap 1: ketika halaman dimuat ulang dengan DevTools jarak jauh terpasang,
konsol service worker mencatat satu `TypeError: Failed to fetch` di fungsi `passthrough` MSW untuk dokumen
halaman. Halaman tetap termuat normal dan konsol aplikasi bersih saat diperiksa terpisah. Hanya terjadi di mode
mock; worker tidak ada di build produksi.

## Hasil test akhir (tahap 6)

Dijalankan 22-12-2026 di branch `feature/kritis-wa` (setelah dialog Dokter PK dan dashboard serah terima shift),
tanpa backend dan tanpa database:

| Perintah | Hasil |
|---|---|
| `npm run typecheck` | Lulus, termasuk `e2e/kritis-wa/` |
| `npx vitest run` | 136/136 lulus (17 file) |
| `npm run build` | Sukses. `dist/` berisi `index.html` dan `validasi.html`. Peringatan yang sudah ada sebelumnya: chunk `main` di atas 500 kB |
| `npm run test:e2e` | 44/44 lulus (±3,3 menit, 3 worker). 24 layar axe: 0 temuan pada semua tingkat |

Peringatan di log server Vite selama e2e sama dengan tahap 5 (`ResizeObserver loop…` dan `VUE_ROUTER_R0100`) dan
tidak menggagalkan test.

**Setelah mode uji coba tanpa OTP (22-12-2026)**, branch yang sama, tanpa backend dan tanpa database:

| Perintah | Hasil |
|---|---|
| `npm run typecheck` | Lulus, termasuk `e2e/kritis-wa/` |
| `npx vitest run` | 143/143 lulus (17 file). Baru: 3 test di `ValidasiDokterView.test.ts` (tanpa OTP dengan label, `with_otp` tanpa label, sesi berakhir lalu "Buka lagi"), 4 test di `mocks.test.ts` (`otp_required`, `open`, 403, 410) |
| `npm run build` | Sukses. Peringatan lama: chunk `main` di atas 500 kB |
| `npm run test:e2e` | 45/45 lulus (±2,5 menit, 3 worker). 24 layar axe, termasuk label "Mode uji coba": 0 temuan pada semua tingkat |

## Checklist uji manual

Yang belum bisa diuji otomatis. Jalankan di mode mock (lihat "Cara mengaktifkan") kecuali disebut lain; butir yang
butuh server sungguhan diulang di staging setelah backend siap. Isi kolom Hasil dengan "Lulus", "Gagal: …", atau
"Tidak berlaku: …", lalu centang kotaknya.

### Pembaca layar (NVDA di Windows atau Orca di Linux, di PC lab)

| | Uji | Yang diharapkan | Hasil | Tanggal | Penguji |
|---|---|---|---|---|---|
| [ ] | Modal alarm muncul (`?scenario=critical`, Analis) | Judul "Nilai kritis baru", nama pasien, parameter, dan nilai dibacakan tanpa harus mencari; fokus pindah ke dalam modal | | | |
| [ ] | Antrean beberapa kasus (`multi_critical`) | Jumlah kasus dan pasien yang sedang aktif jelas dari yang dibacakan | | | |
| [ ] | Formulir laporan, simpan tanpa isian | Label tiap isian dibacakan; tiga pesan wajib dibacakan setelah Simpan | | | |
| [ ] | Toast setelah laporan disimpan dan setelah kirim ulang WA | Pesan sukses dibacakan tanpa memindahkan fokus | | | |
| [ ] | Panel validasi WA (`wa_failed`) | Status tiap baris dibacakan sebagai teks (mis. "Gagal"), bukan hanya warna; arahan telepon terbaca | | | |
| [ ] | Laci riwayat WhatsApp | Judul laci dibacakan saat terbuka; urutan baca riwayat masuk akal | | | |
| [ ] | Halaman dokter di PC (`waiting_reply`) | OTP, pesan "Kode OTP salah. Sisa N percobaan.", status balasan, dan tiga tautan WhatsApp terbaca dengan nama yang jelas | | | |

### Navigasi keyboard penuh (tanpa mouse)

| | Uji | Yang diharapkan | Hasil | Tanggal | Penguji |
|---|---|---|---|---|---|
| [ ] | Alur lab dari modal sampai simpan | Tangani, centang tindakan, isi penerima, jabatan, cara, read-back, Simpan, semua bisa dicapai dengan Tab/Shift+Tab/Spasi/Enter; fokus selalu terlihat | | | |
| [ ] | Fokus di modal | Tab tidak keluar ke halaman di belakang; Esc tidak menutup modal selama berbunyi | | | |
| [ ] | Setelah modal tertutup | Fokus kembali ke tempat yang wajar, bukan ke awal halaman tanpa penanda | | | |
| [ ] | Perkecil dan Lanjutkan | Bar "laporan belum disimpan" bisa dicapai dan dibuka dengan keyboard | | | |
| [ ] | Panel WA dan laci riwayat | Kirim ulang, Kirim ke dokter cadangan, Riwayat, dan tutup laci bisa dengan keyboard; Esc menutup laci | | | |
| [ ] | Dialog laporan Dokter PK (`/nilai-kritis?scenario=critical`, Dokter PK) | "Tangani dan lapor" sampai Simpan bisa dengan keyboard; Esc dan "Tutup" menutup dialog; fokus kembali ke daftar | | | |
| [ ] | Halaman dokter di PC | OTP sampai panel balasan dan "Salin kode" bisa dengan keyboard | | | |

### Bunyi alarm di PC lab

| | Uji | Yang diharapkan | Hasil | Tanggal | Penguji |
|---|---|---|---|---|---|
| [ ] | "Aktifkan suara" di banner | Bunyi uji terdengar dari speaker PC lab | | | |
| [ ] | Volume di jam sibuk | Terdengar dari meja analis terjauh saat ruang lab ramai dan alat berjalan | | | |
| [ ] | Bunyi berulang (`critical`) | Berulang sampai semua kasus berbunyi ditangani, lalu berhenti | | | |
| [ ] | Tab di latar atau jendela diperkecil | Bunyi tetap terdengar paling lambat sekitar 15 detik setelah kasus masuk | | | |
| [ ] | Setelah muat ulang atau buka PC pagi hari | Banner "Aktifkan suara" muncul lagi; setelah satu klik bunyi aktif | | | |
| [ ] | Browser dan versi yang terpasang di PC lab | Semua butir di atas lulus di browser itu (catat nama dan versinya di kolom Hasil) | | | |
| [ ] | Eskalasi (`escalated`) | Bunyi eskalasi terdengar. Polanya sama dengan kasus baru (dua nada 880/660 Hz tiap 1,6 detik); catat di kolom Hasil apakah tim lab butuh bunyi eskalasi yang berbeda | | | |
| [ ] | Bunyi lain di lab (alat, telepon) | Bunyi alarm tidak tertukar dengan bunyi alat atau notifikasi lain | | | |

### Tampilan di HP dokter sungguhan

HP harus bisa membuka server demo (mis. dev server di jaringan yang sama dengan `--host`, atau staging). Uji di
Android (Chrome) dan iPhone (Safari), dan sekali dari dalam WhatsApp (tautan dibuka dari chat).

| | Uji | Android | iPhone | Hasil | Tanggal | Penguji |
|---|---|---|---|---|---|---|
| [ ] | Pembuka, OTP, hasil, dan panel balasan tampil utuh tanpa gulir ke samping | | | | | |
| [ ] | HP layar kecil (lebar ±360 px) dan ukuran huruf sistem diperbesar | | | | | |
| [ ] | Isian OTP membuka keyboard angka | | | | | |
| [ ] | Isi otomatis OTP (`autocomplete="one-time-code"`): catat apakah muncul. OTP dikirim lewat WhatsApp, jadi saran isi otomatis dari SMS mungkin tidak ada | | | | | |
| [ ] | Tautan dibuka dari chat WhatsApp (browser di dalam aplikasi) berfungsi sama | | | | | |
| [ ] | Kembali dari aplikasi WhatsApp ke browser: status diperbarui tanpa muat ulang | | | | | |
| [ ] | "Salin kode" menyalin A7K2 (atau kode terpilih bila salin ditolak) | | | | | |
| [ ] | Keluar otomatis: HP dikunci 10 menit, dibuka lagi, data pasien sudah tidak tampil | | | | | |
| [ ] | Pratinjau tautan di chat WhatsApp hanya "Validasi hasil lab", tanpa data pasien (butuh server dengan rewrite `validasi.html`) | | | | | |
| [ ] | Pembaca layar HP (TalkBack / VoiceOver): status dan tautan WhatsApp terbaca jelas (opsional) | | | | | |

### Tombol wa.me di HP

Di mode mock nomor tujuannya `6281100000000` (contoh). **Jangan tekan Kirim** di WhatsApp; cukup periksa chat dan
teks yang terisi. Ulangi dengan nomor LIS sungguhan di staging.

| | Uji | Android | iPhone | Hasil | Tanggal | Penguji |
|---|---|---|---|---|---|---|
| [ ] | "Setujui lewat WhatsApp" membuka aplikasi WhatsApp ke nomor LIS dengan teks `SETUJU A7K2 ` terisi | | | | | |
| [ ] | "Minta ulang lewat WhatsApp" mengisi `ULANG A7K2 `; "Tambah catatan" mengisi `CATATAN A7K2 ` | | | | | |
| [ ] | HP dengan WhatsApp dan WhatsApp Business sekaligus: muncul pilihan aplikasi, keduanya mengisi teks | | | | | |
| [ ] | HP tanpa WhatsApp: halaman wa.me terbuka dan dokter masih bisa kembali ke halaman validasi | | | | | |
| [ ] | Staging: balasan sungguhan `SETUJU <kode>` dari nomor dokter terdaftar mengubah status di HP dan di lab | | | | | |

## Checklist kesiapan go-live

Flag `VITE_FITUR_KRITIS_WA=true` baru boleh dipakai di build produksi bila semua butir **wajib** tercentang.

| | Butir | Wajib | Penanggung jawab | Status | Tanggal |
|---|---|---|---|---|---|
| [ ] | Endpoint layar lab: `GET /critical-cases?date=today`, `POST .../acknowledge`, `POST .../report` (dengan 409/422 sesuai kontrak) | Wajib | Backend | | |
| [ ] | Endpoint status WA: `GET /validation-requests?status=pending`, `GET .../:id/wa-logs`, `POST .../:id/resend-wa` (403 untuk selain Analis/Koordinator) | Wajib | Backend | | |
| [ ] | Endpoint halaman dokter: `GET /validation-links/:token` (dengan `otp_required`), `POST .../open`, `GET /validation-requests/:id` (Bearer, selalu 200 dengan `decision`) | Wajib | Backend | | |
| [ ] | **Pengaman sebelum data pasien asli.** Tahap uji coba tanpa OTP hanya dengan data dummy. Sebelum go-live dengan data asli wajib salah satu: (a) OTP aktif (`otp_required: true`, `POST .../otp` dan `.../otp/verify`; OTP boleh dikirim lewat WhatsApp yang sama), atau (b) pengaman tautan lengkap: token acak panjang, masa berlaku pendek, tautan mati setelah dokter membalas, terikat satu dokter, dan log setiap kali tautan dibuka. Label "Mode uji coba" tidak boleh tampil di produksi dengan data asli kecuali (b) dipilih dan disetujui. | Wajib | Backend + Komite medis | | |
| [ ] | `GET /validation-requests?order_id=` untuk panel "Catatan dokter (WhatsApp)" di detail hasil | Wajib | Backend | | |
| [ ] | Webhook WhatsApp aktif: pesan masuk tersimpan, parser perintah, pencocokan pengirim + kode, balasan konfirmasi otomatis, idempoten per id pesan | Wajib | Backend | | |
| [ ] | `SETUJU` memanggil `services/hasil.validasi` dan `ULANG` memanggil `services/hasil.kembalikan` (pemisahan tugas dan cek QC tetap berlaku) | Wajib | Backend | | |
| [ ] | Nomor WA tiap Dokter PK dipetakan ke satu akun `DOKTER_PK`; perubahan nomor hanya oleh admin dan tercatat | Wajib | Backend + Admin LIS | | |
| [ ] | Penjadwal eskalasi: kirim ke dokter cadangan saat `escalation_due_at` lewat; berhenti pada TERIMA atau balasan sah | Wajib | Backend | | |
| [ ] | Audit lengkap (Tangani, Tangani eskalasi, lapor, kirim/kirim ulang, OTP, setiap balasan masuk, keputusan), jam server | Wajib | Backend | | |
| [ ] | Jadwal jaga Dokter PK (dokter jaga dan cadangan per waktu) terisi untuk minimal satu bulan ke depan, dengan pemilik yang memperbaruinya | Wajib | Koordinator lab | | |
| [ ] | Master batas nilai kritis (`critical_low`/`critical_high` per pemeriksaan) terisi dan diverifikasi Dokter PK | Wajib | Dokter PK + Koordinator | | |
| [ ] | Setelan `batas_lapor_kritis_menit` disepakati (bawaan 30 menit) | Wajib | Komite medis / Dokter PK | | |
| [ ] | SPO validasi hasil lewat balasan WhatsApp disetujui komite medis (siapa yang boleh, format balasan, jalur cadangan, penyimpanan bukti) | Wajib | Komite medis | | |
| [ ] | Nomor WhatsApp khusus LIS (bukan nomor pribadi), terdaftar di gateway; sebaiknya WhatsApp Business API resmi | Wajib | Manajemen RS + IT | | |
| [ ] | Jalur cadangan telepon disosialisasikan: nomor telepon Dokter PK jaga tersedia di lab, analis tahu kapan wajib menelepon (Gagal, tidak dikenali, eskalasi) | Wajib | Koordinator lab | | |
| [ ] | Rewrite Caddy `/validasi/*` ke `validasi.html` dengan header `no-store`, `no-referrer`, `noindex`; token disamarkan di log akses | Wajib | Pemilik server | | |
| [ ] | Checklist uji manual lulus, termasuk bunyi di PC lab dan HP dokter sungguhan | Wajib | Tim lab + frontend | | |
| [ ] | Uji coba di staging dengan nomor dan HP dokter sungguhan, ujung ke ujung | Wajib | Semua | | |
| [ ] | Pelatihan singkat analis dan Dokter PK (format balasan, arti tiap status) | Wajib | Koordinator lab | | |
| [ ] | Field usulan `escalation_acknowledged_at/by` (alarm eskalasi berhenti di semua PC) | Sangat disarankan | Backend | | |
| [ ] | `order_id`/`no_lab` di `PendingValidation`; `wa_status` per kasus di `/critical-cases` | Disarankan | Backend | | |
| [ ] | SSE/WebSocket untuk `critical-cases`; ingat perangkat 12 jam setelah OTP | Opsional | Backend | | |

## Batasan yang diketahui

- **Jeda antar layar.** Lab memperbarui data tiap 15 detik, halaman dokter tiap 10 detik. Kasus yang sudah
  ditangani di satu PC bisa masih tampil di PC lain sampai 15 detik. Hilang bila backend menyediakan SSE/WebSocket.
- **Pengenalan eskalasi di memori layar.** Eskalasi yang sudah ditekan "Tangani" berbunyi lagi setelah halaman
  dimuat ulang, dan PC lain tetap berbunyi, sampai backend mengirim `escalation_acknowledged_at/by`.
- **Suara butuh satu klik per sesi browser** (kebijakan autoplay). Sampai diklik, peringatan "suara belum aktif"
  tetap tampil dan modal tetap muncul tanpa bunyi.
- **Flag dibaca saat build.** Menyalakan atau mematikan fitur berarti build dan deploy ulang.
- **Halaman dokter selalu minta OTP lagi** (bila `otp_required` true) setelah muat ulang atau keluar otomatis
  (token hanya di memori). Ini disengaja; "ingat perangkat" belum dibuat. Tanpa OTP, tautan dibuka ulang lewat
  `open`.
- **Tahap uji coba tanpa OTP**: siapa pun yang memegang tautan bisa melihat hasil selama tautan aktif. Hanya untuk
  data dummy.
- **Mock hanya untuk demo.** Data mock ada di memori tiap tab. Sinkron antar tab lewat `BroadcastChannel` hanya di
  profil browser yang sama dengan `?scenario=` yang sama; tidak antar browser atau antar PC. Layar lab di mode mock
  tetap butuh backend lokal untuk login.
- **Nomor contoh di mock** (`6281100000000`) bisa saja nomor sungguhan; jangan mengirim pesan ke nomor itu.
- **Frontend tidak memfilter** daftar permintaan WA per shift atau umur; semua yang dikirim API ditampilkan.
- **Baris status WA belum bisa dibuka ke order-nya** sampai `PendingValidation` membawa `order_id`/`no_lab`.
- **Penolakan SETUJU oleh QC atau pemisahan tugas** belum punya tampilan khusus di lab; menunggu keputusan nilai
  `wa_status` dari backend.
- **Aksesibilitas** baru diuji otomatis (axe, sekitar sepertiga kriteria WCAG); pembaca layar dan keyboard masih di
  checklist manual.
- **Warna screenshot tahap 1–4** sedikit lebih terang daripada tampilan terbaru (diambil sebelum perbaikan kontras).
- **Dokter PK yang menekan "Tangani dan lapor"** mengubah kasus menjadi Ditangani, sehingga alarm untuk kasus itu
  berhenti di PC analis pada polling berikutnya. Ini sesuai keputusan, tetapi perlu diketahui tim lab.
- **Laporan ganda.** Frontend tidak mencegah dua petugas di PC berbeda mengisi laporan kasus yang sama; aturannya
  menunggu backend (pertanyaan terbuka 7).
- **Bahasa** halaman dokter dan pesan hanya Bahasa Indonesia.

## Risiko dan keputusan

| Risiko | Keputusan / mitigasi |
|---|---|
| Tahap uji coba tanpa OTP (keputusan 22-12-2026) | Dokter membuka tautan WA hanya untuk **melihat** hasil, tanpa OTP, lalu memvalidasi dengan membalas WhatsApp; backend membaca balasan dan memasukkannya ke LIS. Tahap ini **hanya boleh dengan data dummy**. Halaman menampilkan label "Mode uji coba" selama `otp_required` false. Komponen OTP tetap ada dan aktif lagi bila API mengirim `otp_required: true`, tanpa mengubah frontend. |
| Go-live dengan data pasien asli | **Wajib** salah satu sebelum data asli dipakai: (a) **OTP**, boleh dikirim lewat WhatsApp yang sama; atau (b) **pengaman tautan**: token acak panjang, masa berlaku pendek, tautan mati setelah dokter membalas, terikat ke satu dokter, dan log setiap kali tautan dibuka. Masuk "Checklist kesiapan go-live" sebagai butir wajib. |
| Kerahasiaan data pasien | Dengan OTP aktif, data pasien hanya tampil di halaman setelah OTP (tahap uji coba: lihat baris pertama). Pesan WhatsApp (notifikasi, OTP, konfirmasi) tidak memuat nama, nomor RM, atau nilai; hanya kode permintaan dan tautan. Pratinjau tautan memakai judul umum (`validasi.html`). Token akses hanya di memori dan halaman keluar otomatis setelah 10 menit tidak aktif. |
| Nomor WA sebagai identitas dokter | Keputusan sah hanya bila pengirim = nomor dokter tujuan yang terdaftar dan dipetakan ke akun Dokter PK. Nomor lain diabaikan dan dicatat. Perubahan nomor dokter harus lewat admin LIS dan tercatat di audit. Risiko sisa: HP dokter dipakai orang lain; dimitigasi dengan OTP untuk melihat hasil (setelah tahap uji coba) dan kode per permintaan, tetapi tidak dihilangkan. |
| Gateway WhatsApp tidak resmi bisa diblokir | Bila gateway tidak resmi (bukan WhatsApp Business API), nomor LIS bisa diblokir sewaktu-waktu. Telepon tetap jalur cadangan: arahan "Hubungi dokter lewat telepon" tampil di lab saat kirim gagal, balasan tidak dikenali, dan eskalasi. |
| Dasar hukum dan prosedur | Validasi hasil lewat balasan WhatsApp harus dituangkan dalam SPO rumah sakit (siapa yang boleh, format balasan, jalur cadangan, penyimpanan bukti) dan disetujui komite medis sebelum dipakai di produksi. Sampai itu ada, flag tetap mati. |
| Keputusan ganda atau salah sasaran | Satu kode per permintaan; balasan kedua untuk permintaan yang sudah diputuskan diabaikan dan dicatat. Halaman dokter menampilkan "sudah divalidasi dokter lain" bila dokter lain lebih dulu. Lab tidak punya tombol setujui. |
| Balasan dokter ambigu | Parser ketat: hanya `SETUJU`, `ULANG` (wajib alasan), `CATATAN`, `TERIMA`. Selain itu "Balasan tidak dikenali", status tidak berubah, eskalasi tetap berjalan, lab diarahkan menelepon. |
| Alarm tidak terdengar | Modal tetap muncul walau suara mati; peringatan "suara belum aktif" tidak bisa ditutup permanen; eskalasi mengulang alarm. Volume dan speaker PC lab masuk checklist uji manual. |
| Pemantauan terputus (jaringan atau server) | Layar lab menampilkan "Pemantauan nilai kritis terputus" saat polling gagal. Lab kembali ke prosedur telepon. |
| Fitur menyala sebelum backend siap | Flag mati secara bawaan dan hanya menyala lewat variabel build yang disengaja; selama mati tidak ada panggilan ke endpoint baru (diuji di `flag-mati.spec.ts`). |

## Pertanyaan terbuka

Pertanyaan untuk backend beserta konteksnya ada di [`../api-requests.md`](../api-requests.md) (bagian ringkasan di
atas). Ringkasnya:

1. Tautan dokter setelah keputusan: tetap `active` sampai kedaluwarsa (usulan frontend) atau langsung `used`?
2. Nilai `wa_status` atau field untuk SETUJU yang ditolak `hasil.validasi` (QC belum lulus, pemisahan tugas)?
3. Kasus `new` yang belum ditekan "Tangani" melewati `batas_lapor_kritis_menit`: perlu `escalated`, atau cukup
   banner "kritis terlambat lapor" yang ada?
4. `GET /critical-cases?date=today`: perlu filter per unit/ruang?
5. Tambah `order_id` dan `no_lab` ke `PendingValidation`?
6. "Ingat perangkat 12 jam" setelah OTP: dipakai atau tidak? (Frontend perlu diubah bila dipakai.)
7. Dua petugas mengisi laporan kasus yang sama hampir bersamaan (mis. analis di modal alarm dan Dokter PK di
   daftar): laporan kedua ditolak 409, atau disimpan sebagai laporan tambahan?
8. Tanpa OTP: setuju dengan `POST /validation-links/:token/open`? Untuk go-live dengan data asli: OTP lewat WA atau
   pengaman tautan pengganti?

Sudah diputuskan (21-12-2026): hak akses Tangani dan lapor. Alarm dan modal tetap untuk Analis dan Koordinator;
Dokter PK boleh menangani dan melapor dari halaman Nilai kritis. Backend diminta mengizinkan ketiganya di
`acknowledge`/`report` dan memastikan Koordinator eksplisit diizinkan di `lapor-kritis` (lihat `api-requests.md`).

Untuk rumah sakit (bukan backend): gateway WhatsApp Business API resmi atau tidak, dan siapa pemilik jadwal jaga
serta master batas nilai kritis.
