# Dashboard (tampilan baru)

Halaman **Dashboard** versi baru untuk peran lab. Pertanyaan yang dijawab, urut dari yang paling mendesak: apa yang
harus ditindak sekarang, di tahap mana sampel menumpuk, bagaimana keadaan hari ini, dan apakah alat tersambung.
Panel serah terima "Pasien belum selesai" tetap di bawah, seperti sebelumnya.

> **Status: di balik flag `VITE_FITUR_DASHBOARD_BARU`, mati di build biasa.** Semua angka memakai endpoint yang
> sudah ada. Tiga kolom tambahan di `GET /laporan/dashboard` masih **usulan frontend**. Sampai kolom itu ada,
> layar memakai tampilan cadangan yang jujur (lihat [Batasan yang diketahui](#batasan-yang-diketahui)).

Kode:

- halaman dan bagiannya: `src/features/dashboard/`;
- adapter API: `src/api/dashboard.ts`;
- mock: `src/mocks/dashboard.ts`;
- perubahan di luar folder fitur: lencana dan banner di `src/layouts/AppLayout.vue`, pilihan halaman di
  `src/router/index.ts`, angka "kemarin" dari `src/components/PasienBelumSelesai.vue` dan `src/lib/serahTerima.ts`.

## Siapa melihat apa

Dashboard baru hanya untuk peran yang boleh membaca `GET /laporan/dashboard`: **ADMIN, ANALIS, DOKTER_PK**, dan
**KOORDINATOR** (mewarisi hak ANALIS). **SAMPLING dan KASIR tetap melihat dashboard lama** (keputusan 3). Untuk
mereka tidak ada permintaan endpoint baru.

| Bagian | ADMIN | ANALIS / KOORDINATOR | DOKTER_PK |
|---|---|---|---|
| Kepala: "Cari pasien atau order" | ya | ya | ya |
| Kepala: "Registrasi pasien" | ya | ya | tidak |
| Perlu tindakan: tombol nilai kritis | **"Lihat"** (biasa, bukan merah) | "Laporkan sekarang" (merah) atau "Laporkan" | sama dengan ANALIS |
| Alur sampel: Menunggu sampling, Belum diterima lab | tautan | tautan | **teks biasa** (tanpa "Buka daftar") |
| Alur sampel: Hasil belum diisi, Menunggu verifikasi, Menunggu validasi dokter | tautan | tautan | tautan |
| Baris kecil: Tabung ditolak | ke Sampling | ke Sampling | ke Laporan |
| Baris kecil: Revisi belum disampaikan | ke Hasil tahap revisi | ke Hasil tahap revisi | ke Hasil tahap revisi |
| Baris kecil: Pasien order kemarin | ke panel di bawah | ke panel di bawah | ke panel di bawah |
| Hari ini, Alat lab, panel serah terima | ya | ya | ya |

Tombol dan tautan hanya muncul bila peran itu boleh membuka halaman tujuannya (`meta.peran` di
`src/router/index.ts`). Selain itu angkanya tampil sebagai teks biasa. ADMIN tidak mendapat tombol "Laporkan",
karena backend hanya mengizinkan ANALIS dan DOKTER_PK melapor nilai kritis.

## Isi tiap bagian

### Kepala halaman

Judul **Dashboard**, tanggal lengkap (WIB), dan "Diperbarui otomatis, terakhir pukul HH.MM". Jamnya adalah waktu
`/laporan/dashboard` terakhir **berhasil** dimuat, bukan jam sekarang. Sebelum ada data tertulis "Diperbarui
otomatis tiap menit." Di kanan ada tombol "Cari pasien atau order" (ke Daftar order) dan "Registrasi pasien", sesuai
peran.

### Perlu tindakan sekarang

Daftar hal yang harus ditindak. Bila tidak ada, tampil satu kotak hijau: "Tidak ada yang perlu ditindak". Status
selalu ditandai ikon, teks, dan warna sekaligus. Perubahan isi diumumkan ke pembaca layar (`aria-live="polite"`),
tetapi tidak saat halaman pertama kali dimuat.

**Urutan prioritas** (`itemPerluTindakan` di `logika.ts`). Satu item per jenis, dan beberapa nilai kritis digabung
jadi satu item:

1. **Nilai kritis lewat batas lapor** (latar merah, tombol utama merah). Muncul bila `kritis.terlambat` > 0.
2. **Nilai kritis belum lewat batas** (tanda kuning). Muncul bila ada yang belum dilaporkan tetapi belum ada yang
   lewat batas.
3. **Layanan interfacing tidak berjalan** (`layanan_alat_mati`), disertai jumlah alat terdampak dan arahan isi
   manual.
4. **Alat terputus.** Dihitung dengan aturan yang sama dengan halaman Alat lab (`statusDari`). Item ini tidak muncul
   saat layanan interfacing mati, karena status alat tidak bisa dipastikan.
5. **QC hari ini belum diinput atau ditolak.** Rincian per material diambil dari `GET /qc/material`.

**Teks item nilai kritis:**

- Tanpa rincian dari backend (keadaan sekarang): "Nilai kritis belum dilaporkan" atau "N nilai kritis belum
  dilaporkan", lalu keterangan batas lapor dan teks **"Detail belum tersedia."**
- Dengan rincian (kolom usulan `belum_lapor_daftar`): judul menyebut pemeriksaan dan lamanya, misalnya "Nilai
  kritis Kalium belum dilaporkan, sudah 42 menit". Tiap kasus menjadi satu baris: pemeriksaan, nilai, satuan,
  **no. RM**, ruang, dan menit, ditambah "(lewat batas)" bila sudah lewat batas. Kasus diurutkan dari yang terlama.
  Nama pasien dan NIK tidak pernah ditampilkan: adapter membuang kolom itu bila ikut terkirim.

### Alur sampel, yang belum selesai

Lima tahap berurutan:

1. Menunggu sampling (order)
2. Belum diterima lab (tabung)
3. Hasil belum diisi (order)
4. Menunggu verifikasi (order)
5. Menunggu validasi dokter (order)

- Tahap yang bisa dibuka adalah tautan. Kotaknya selalu bertanda **"Buka daftar ›"** dan punya gaya hover dan fokus
  yang jelas. Tahap yang tidak bisa dibuka peran itu tampil sebagai teks biasa, tanpa penanda.
- **Antrean terbanyak** (`tahapTerbanyak`): paling banyak satu tahap ditandai ikon dan teks "antrean terbanyak".
  - Yang ditandai adalah tahap dengan jumlah terbesar yang lebih dari 0.
  - Bila ada seri, yang ditandai **tahap paling awal**, karena antrean di hulu menahan semua tahap sesudahnya.
  - Bila semua tahap nol, tidak ada yang ditandai.
- Tahap dengan nilai 0 tampil pudar dengan teks "tidak ada antrean", tetapi tetap bisa dibuka.

Di bawahnya ada tiga baris kecil:

- **Tabung ditolak, kemarin dan hari ini** (`tolak`).
- **Revisi belum disampaikan ke pengirim** (`revisi_belum_disampaikan`). Baris ini menggantikan butir yang sama di
  banner global.
- **Pasien order kemarin yang belum selesai.** Tautan ini melompat ke panel serah terima di halaman yang sama dan
  memindahkan fokus ke sana; URL tidak berubah. Sumber angkanya ada di bagian
  [Sumber data](#sumber-data-dan-pembaruan).

### Hari ini

Empat kotak:

| Kotak | Isi | Tanda |
|---|---|---|
| Order masuk | `order.total`, dengan "N CITO" atau "Tanpa CITO". Bila nol: "Belum ada order hari ini". | – |
| TAT median | `tat.median_menit` menit, dihitung dari diterima lab sampai divalidasi, plus jumlah hasil divalidasi hari ini. Sebelum ada hasil: "Belum ada hasil". | – |
| QC lulus | "X dari Y" (hasil peringatan 1-2s dihitung lulus, tetapi disebut). Tanpa material aktif: "Tidak ada". | merah bila ada yang ditolak; kuning bila ada yang belum diinput atau peringatan; hijau bila semua lulus |
| Nilai kritis | Sekarang: jumlah yang belum dilaporkan, dengan keterangan **"belum dilaporkan (semua tanggal)"**. Setelah ada `kritis.hari_ini`: "Nilai kritis hari ini", jumlah, dan berapa yang sudah dilaporkan. | merah bila ada yang lewat batas; kuning bila ada yang belum dilaporkan |

Di layar 1280px ke atas, "Hari ini" dan "Alat lab" tampil berdampingan. Di 1024px keduanya bertumpuk.

### Alat lab

Tabel alat aktif:

- **Alat:** nama alat, bertaut ke halaman Alat lab.
- **Sambungan:** lencana status menurut aturan halaman Alat lab, selalu ikon dan teks. Saat layanan interfacing
  mati, kolom ini berisi "Layanan mati". Alat yang terputus ditambah keterangan dari `status_ket`.
- **Data terakhir:** jam (hari ini), atau tanggal dan jam, atau "Tidak ada". Berisi "Tidak diketahui" bila
  `/alat/status` gagal dimuat.
- **Pesan perlu tindakan:** "N pesan" bertaut ke Alat lab, atau "Tidak ada". Kolom ini menggantikan butir yang sama
  di banner global.

"Lihat semua" membuka halaman Alat lab. Bila `/alat/status` gagal, tabel tetap tampil dari data laporan, ditambah
catatan "Data terakhir dan keterangan alat tidak bisa dimuat." dan tombol "Coba lagi".

### Panel serah terima "Pasien belum selesai"

Komponen yang sudah ada (`PasienBelumSelesai.vue`), tidak diubah tampilannya. Panel ini sekarang punya id
`#pasien-belum-selesai` dan bisa menerima fokus, sebagai tujuan tautan "Pasien order kemarin". Panel juga mengirim
jumlah pasien (per No. RM) dengan order kemarin yang belum selesai ke dashboard (`jumlahKemarin`).

### Keadaan memuat dan gagal

- **Memuat pertama kali:** tiap bagian menampilkan kerangka seukuran isinya (`aria-busy="true"`); lihat screenshot
  19–20.
- **`/laporan/dashboard` gagal dan belum ada data:** keempat bagian menampilkan "Gagal memuat bagian ini." beserta
  pesan galatnya dan tombol "Coba lagi"; lihat screenshot 21–22.
- **Pembaruan di latar gagal:** data lama tetap tampil. "Perlu tindakan" menambah catatan "Gagal memperbarui.
  Menampilkan data pukul HH.MM." dan tombol "Coba lagi".
- **`/qc/material` gagal:** item QC tetap ada, tanpa rincian per material.

## Tujuan tiap tombol dan tautan

| Tombol / tautan | Flag kritis-wa **menyala** | Flag kritis-wa **mati** |
|---|---|---|
| Nilai kritis: "Laporkan sekarang" / "Laporkan" (ANALIS, KOORDINATOR, DOKTER_PK) | `/nilai-kritis` | Satu kasus dengan rincian: `/hasil/order/:order_id`. Selain itu: `/hasil?tahap=isi` |
| Nilai kritis: "Lihat" (ADMIN) | `/nilai-kritis` | sama dengan kolom kiri ("mati") |
| Layanan interfacing mati, alat terputus: "Buka Alat lab" | `/alat` | `/alat` |
| QC: "Isi QC" | `/qc` | `/qc` |
| Alur: Menunggu sampling | `/sampling` | `/sampling` |
| Alur: Belum diterima lab | `/penerimaan` | `/penerimaan` |
| Alur: Hasil belum diisi / Menunggu verifikasi / Menunggu validasi dokter | `/hasil?tahap=isi` / `verifikasi` / `validasi` | sama |
| Tabung ditolak | ADMIN, ANALIS, KOORDINATOR: `/sampling`; DOKTER_PK: `/laporan` | sama |
| Revisi belum disampaikan | `/hasil?tahap=revisi` | sama |
| Pasien order kemarin | lompat ke `#pasien-belum-selesai` | sama |
| Alat lab: nama alat, "N pesan", "Lihat semua" | `/alat` | `/alat` |
| Kepala: "Cari pasien atau order" / "Registrasi pasien" | `/order` / `/registrasi` | sama |

Semua tujuan ini diuji di e2e (`tujuan.spec.ts`, `kritis-wa-mati.spec.ts`).

## Sumber data dan pembaruan

| Angka / isi | Sumber |
|---|---|
| Alur sampel (lima tahap), tabung ditolak, revisi belum disampaikan | `GET /laporan/dashboard`: `antrean`, `tolak`, `revisi_belum_disampaikan` |
| Order masuk, CITO, TAT median, ringkasan QC, nilai kritis (jumlah, lewat batas, batas menit) | `GET /laporan/dashboard`: `order`, `tat`, `qc`, `kritis` |
| Daftar alat aktif, status sambungan, layanan mati, pesan perlu tindakan per alat | `GET /laporan/dashboard`: `alat[]`, `layanan_alat_mati` |
| Keterangan alat terputus, data terakhir per alat | `GET /alat/status` (`status_ket`, `pesan_terakhir`) |
| Rincian QC (material mana yang belum diinput atau ditolak) | `GET /qc/material` (`status_hari_ini`, hanya material aktif dan belum kedaluwarsa, sama dengan backend) |
| Pasien order kemarin yang belum selesai | Kolom usulan `pasien_belum_selesai_kemarin`. Sampai kolom itu ada: **dihitung dari `GET /order?tanggal=<kemarin>`** yang dimuat panel serah terima (lihat di bawah) |
| Panel serah terima | `GET /order?tanggal=` untuk kemarin dan hari ini (sudah ada) |
| Banner global dan lencana menu | `GET /hasil/peringatan` (sudah ada, dimuat AppLayout), plus `GET /alat/status` untuk titik merah Alat lab |

**Cara hitung sementara "pasien order kemarin"** (`belumSelesaiKemarin` di `src/lib/serahTerima.ts`):

- yang diambil adalah order dengan tanggal order (WIB) = kemarin, status bukan `SELESAI` dan bukan `BATAL`;
- **yang dihitung pasien, bukan order**: order-order itu dikelompokkan per **No. RM** (`no_rm`, tanpa spasi di
  tepi). Satu pasien dengan dua order kemarin yang belum selesai terhitung 1, sama dengan definisi usulan backend;
- **order tanpa No. RM** (kosong atau hanya spasi) tidak bisa dipastikan pasiennya, jadi dihitung satu per satu
  menurut id order dan tidak digabung satu sama lain. Kontrak `OrderRingkas.no_rm` sebenarnya wajib diisi, jadi ini
  hanya pengaman;
- order yang sama terbawa dua kali dari dua tanggal tetap dihitung sekali;
- bila panel gagal memuat, angkanya kosong dan tautan bertuliskan "lihat daftar";
- begitu backend mengirim `pasien_belum_selesai_kemarin`, angka dari backend yang dipakai, tanpa perubahan frontend.

**Pembaruan otomatis** (`useDashboard.ts`, vue-query):

- `/laporan/dashboard`, `/qc/material`, dan `/alat/status` dimuat ulang **tiap 60 detik** selama tab terlihat.
- **Saat tab disembunyikan, tidak ada permintaan sama sekali** (`refetchIntervalInBackground: false`). Saat tab
  kembali terlihat, data **langsung dimuat ulang** bila sudah lebih dari 5 detik.
- Bila permintaan gagal, dicoba sekali lagi setelah 2 detik. Data lama tidak dikosongkan saat pembaruan gagal.
- Tiap endpoint punya query sendiri, jadi galat satu endpoint tidak mengosongkan bagian lain.
- `/alat/status` memakai kunci query yang sama dengan halaman Alat lab dan lencana menu. Dengan begitu satu
  permintaan melayani ketiganya.
- Panel serah terima dan `/hasil/peringatan` di AppLayout punya pewaktu sendiri seperti sebelumnya (60 detik). Panel
  serah terima tetap memuat saat tab tersembunyi. Perilaku ini sudah ada sebelum fitur ini dan tidak diubah.

## Banner global dan lencana menu

**Banner eskalasi** di atas setiap halaman (AppLayout) punya empat butir dari `/hasil/peringatan`: nilai kritis
terlambat, revisi belum disampaikan, layanan alat mati, dan pesan alat perlu tindakan. Aturannya:

- **Di Dashboard baru, saat `/laporan/dashboard` berhasil dimuat**, butir yang sudah punya tempat di dashboard
  disembunyikan dari banner, supaya tidak tampil dua kali. Keempat butir sekarang sudah punya tempat:

  | Butir banner | Tempatnya di dashboard (`TEMPAT_DI_DASHBOARD` di `sinyal.ts`) |
  |---|---|
  | `kritis_terlambat` | Perlu tindakan sekarang |
  | `layanan_alat_mati` | Perlu tindakan sekarang |
  | `revisi_belum_disampaikan` | Alur sampel, baris kecil |
  | `pesan_alat_perlu_tindakan` | Alat lab, kolom pesan perlu tindakan |

- **Saat data dashboard masih dimuat atau gagal** (termasuk pembaruan berikutnya yang gagal), banner tampil utuh,
  supaya peringatan tidak pernah hilang dari layar.
- **Di halaman lain**, banner tampil seperti biasa.
- **Flag mati:** banner persis seperti sebelumnya.

**Test kesetaraan** (`DashboardBaru.test.ts`, test integrasi AppLayout + DashboardBaru dengan mock
`dashboard_ramai`):

1. Di halaman lain, banner harus memuat keempat butir, masing-masing bertanda `data-isi`, dan himpunannya harus sama
   dengan kunci `TEMPAT_DI_DASHBOARD`. Setiap kolom `/hasil/peringatan` harus berupa butir banner atau tercatat di
   `BUKAN_ISI_BANNER` beserta alasannya. Kolom baru di peringatan membuat test gagal sampai digolongkan.
2. Di Dashboard, setelah data dimuat: setiap butir yang hilang dari banner **harus benar-benar tampil** di dashboard,
   yaitu ada elemen `[data-isi-banner="<butir>"]`. Butir yang tetap di banner harus tepat butir yang tempatnya
   `null`.

Jadi menambah butir banner baru, atau memindahkan isi, tidak bisa diam-diam membuat peringatan hilang dari layar.
e2e `banner.spec.ts` memeriksa hal yang sama di peramban (dimuat, gagal, memuat, dan halaman lain).

**Lencana menu** (keputusan 5). Hanya berlaku saat flag dashboard menyala:

- Alat lab mendapat titik merah juga untuk **alat aktif yang terputus** (aturan `statusDari`), bukan hanya untuk
  layanan mati dan pesan perlu tindakan.
- Bila flag kritis-wa juga menyala, lencana **nilai kritis terlambat pindah dari menu Hasil ke menu Nilai kritis**.
  Satu angka tidak pernah tampil di dua menu.
- Bila kritis-wa mati, lencana kritis tetap di Hasil.

Lihat screenshot 15–18.

## Flag, mock, dan cara menjalankan

**Flag** `VITE_FITUR_DASHBOARD_BARU` (`src/features/dashboard/flag.ts`):

- **menyala** di `npm run dev:mock`, atau di build dengan `VITE_FITUR_DASHBOARD_BARU=true npm run build`;
- **mati** di build biasa. Dashboard lama dan AppLayout tampil persis seperti sebelumnya, tanpa permintaan endpoint
  baru, termasuk `/alat/status` dari AppLayout. Hal ini dibandingkan piksel demi piksel di e2e `flag-mati.spec.ts`.

**Skenario mock** (`npm run dev:mock`, lalu `/dashboard?scenario=<nama>` atau pilih di panel skenario). Data fiktif,
tanpa nama pasien.

| Skenario | Isi |
|---|---|
| `dashboard_ramai` | Bentuk backend sekarang: 1 nilai kritis lewat batas ("Detail belum tersedia"), layanan interfacing mati, 2 QC belum diinput, antrean di semua tahap, 1 pesan alat. |
| `dashboard_ramai_rinci` | Sama dengan `ramai`, ditambah ketiga kolom usulan: rincian kasus (Kalium, RM fiktif, ICU, 42 menit), kritis hari ini 3/2, pasien kemarin 2. |
| `dashboard_banyak_kritis` | 3 nilai kritis (1 lewat batas), antrean seri (ditandai tahap paling awal), QC dengan peringatan. |
| `dashboard_aman` | Tidak ada yang perlu ditindak (kotak hijau), semua QC lulus. |
| `dashboard_galat_sebagian` | `/alat/status` gagal: Data terakhir "Tidak diketahui", Coba lagi; satu alat terputus; nilai kritis belum lewat batas. |
| `dashboard_kosong` | Belum ada order, belum ada alat aktif, belum ada material QC. |
| `dashboard_galat` | `/laporan/dashboard` menjawab 500: semua bagian "Gagal memuat bagian ini." + Coba lagi. |
| `dashboard_memuat` | Permintaan dashboard tidak pernah dijawab: kerangka memuat. |

**Menjalankan test** (dari `frontend/`):

| Perintah | Isi |
|---|---|
| `npx vitest run src/features/dashboard src/api/dashboard.test.ts src/mocks/dashboard.test.ts src/layouts` | Unit test dashboard: logika, komponen, adapter, mock, banner, dan lencana |
| `npm test` | Seluruh unit test |
| `npm run typecheck` | Pemeriksaan tipe, termasuk e2e |
| `npm run test:e2e:dashboard` | e2e dashboard: 3 server Vite × 2 lebar (1440x900, 1024x768); tidak butuh backend |

e2e dashboard (`e2e/dashboard/`) berjalan di tiga server yang dinyalakan Playwright sendiri:

- **5197** (mock, semua flag menyala): skenario, peran, tujuan, banner, refetch, keyboard, axe.
- **5198** (dashboard menyala, kritis-wa mati, tanpa MSW): data diteruskan dari halaman mock 5197 dengan skenario
  yang sama.
- **5199** (semua flag mati): dibandingkan piksel dengan screenshot 25–26. Sampai audit tata letak 29-12-2026
  pembandingnya 23–24, yang dibuat dari kode sebelum fitur ini (commit `4fd8d87`). Audit itu mengubah banner global
  dan jarak menu untuk semua pengguna, jadi pembanding dibuat ulang setelah selisihnya diperiksa. Cara membuat ulang
  pembanding ada di kepala `flag-mati.spec.ts`.

Selalu jalankan Playwright dengan `-c` atau lewat skrip npm. `npx playwright test` tanpa `-c` memakai
`playwright.config.ts`, yaitu e2e full-stack yang menyiapkan backend dan database `lis_test`.

### Pengaman backend di e2e

Ketiga config e2e tanpa backend (`kritis-wa`, `koneksi-alat`, `dashboard`) memakai `e2e/pengaman-backend.ts`. Ada
dua lapis:

1. **Peramban.** Permintaan yang menuju backend asli dibatalkan sebelum dikirim, dan **test langsung gagal**
   dengan pesan yang menyebut method dan URL-nya. Permintaan seperti itu ada tiga jenis:
   - path `/api` yang tidak dijawab MSW atau stub, yang akan diteruskan proxy Vite ke port 8000;
   - port backend 8000/8010;
   - host di luar mesin ini.

   Konteks yang dibuat test sendiri (`browser.newContext()`) ikut dipasangi pengaman.
2. **Server Vite.** Dengan `LIS_E2E_TANPA_BACKEND=1` (diisi ketiga config), proxy `/api` ke backend dimatikan.
   - Permintaan `/api` yang tetap sampai ke server dicatat per test (lewat header `x-lis-e2e-test`) dan dijawab
     503, jadi tidak pernah diteruskan.
   - Test yang punya catatan seperti itu digagalkan setelah konteksnya ditutup.
   - Lapis ini menangkap permintaan yang lolos dari rute peramban, misalnya permintaan yang diteruskan Playwright
     saat halaman ditutup di tengah permintaan.

Satu-satunya config yang **sengaja memakai backend** adalah `playwright.config.ts` (`e2e/alur-lengkap.spec.ts`,
full-stack, port 8010). Pengecualian ini tertulis di kepala config itu, dan config itu tidak memakai pengaman.

Bukti bahwa pengaman bekerja ada di `e2e/dashboard/pengaman-backend.spec.ts`:

- `arahBackend` menandai URL yang benar;
- permintaan ke backend dibatalkan dan dilaporkan dengan URL-nya;
- server Vite menjawab 503 dan mencatatnya;
- test yang memanggil backend lewat peramban maupun lewat server **gagal**. Hasil ini dibalik dengan `test.fail`;
  untuk melihat pesan aslinya, jalankan dengan `BUKTI_PENGAMAN_TAMPIL=1`.

### Hasil test terakhir

24 Desember 2026. Saat itu tidak ada layanan LIS yang berjalan: tidak ada backend di port 8000/8010, server Vite,
maupun database LIS. Semua e2e berjalan tanpa backend.

| Perintah | Hasil |
|---|---|
| `npm run typecheck` | bersih (diulang 25 Desember setelah hitungan per No. RM) |
| `npx vitest run --reporter=dot` | 35 berkas, 395/395 lulus (25 Desember, setelah hitungan per No. RM) |
| `npm run test:e2e:dashboard` | 116 lulus, 2 dilewati (pembuat pembanding 23–24), 5,4 menit; axe tanpa temuan |
| `npm run test:e2e` (kritis-wa) | 45/45 lulus, 2,4 menit |
| `npm run test:e2e:koneksi-alat` | 34 lulus, 1 dilewati (pembuat pembanding), 2,3 menit |

Uji mutasi yang pernah dijalankan:

- Refetch tetap jalan saat tab tersembunyi (`refetchIntervalInBackground: true`): e2e refetch gagal.
- `teruskanKeMock` menutup halaman uji sebelum konteksnya: lapisan server pengaman menggagalkan 6 test
  kritis-wa-mati, masing-masing dengan URL permintaannya.

## Batasan yang diketahui

- **Rincian nilai kritis menunggu backend.** Sampai `kritis.belum_lapor_daftar` ada, item nilai kritis tertulis
  "Detail belum tersedia." Tombol "Laporkan" saat flag kritis-wa mati diarahkan ke Hasil tahap isi, bukan ke order
  kasusnya.
- **Nilai kritis di "Hari ini" masih semua tanggal.** Sampai `kritis.hari_ini` ada, kotak itu berisi "N belum
  dilaporkan (semua tanggal)", bukan jumlah nilai kritis hari ini.
- **Pasien order kemarin dihitung dari `/order`, per No. RM.** Angka ini dihitung dari data panel serah terima
  (`GET /order?tanggal=<kemarin>`). `/order` tidak membawa id pasien, jadi pasien dikenali dari No. RM; order tanpa
  No. RM dihitung satu per satu. Bila panel gagal memuat, angkanya tidak ada ("lihat daftar"). Kolom usulan
  `pasien_belum_selesai_kemarin` menggantikan hitungan ini.
- **Halaman khusus komputer.** Kerangka LIS punya lebar minimum 1024px; layar yang lebih sempit bergulir mendatar.
  Dashboard diuji di 1024x768 dan 1440x900. "Hari ini" dan "Alat lab" berdampingan mulai 1280px.
- **Order lebih lama dari kemarin** tidak masuk panel serah terima. Ini batasan lama panel itu (lihat
  `GET /order/belum-selesai` di `api-requests.md`).
- **Panel serah terima tetap memuat saat tab tersembunyi** (perilaku lama, di luar fitur ini). Test refetch hanya
  menghitung tiga endpoint dashboard.

## Ketergantungan ke backend

Kontrak untuk backend ada di [`api-requests.md`](api-requests.md), bagian **"2026-12-24 · Dashboard (rincian nilai
kritis di "Perlu tindakan sekarang")"**. Ringkasnya:

- **Dipakai apa adanya:** `GET /laporan/dashboard`, `GET /alat/status`, `GET /qc/material`, `GET /order?tanggal=`,
  `GET /hasil/peringatan`.
- **Usulan frontend:** tiga kolom tambahan di `GET /laporan/dashboard`, tanpa endpoint baru:
  - `kritis.belum_lapor_daftar[]` (tanpa nama pasien);
  - `kritis.hari_ini`;
  - `pasien_belum_selesai_kemarin`.

## Temuan lain

Hal di luar fitur ini yang terlihat selama pengerjaan dicatat di [`temuan-lain.md`](temuan-lain.md) untuk
dikerjakan terpisah, dan tidak diubah di branch ini:

1. Latar sidebar hanya setinggi layar pada screenshot satu halaman penuh.
2. Menu ADMIN perlu digulir sampai menu terakhir di tinggi 768 dan 900px.
3. Test e2e koneksi alat "tambah alat TCP client" kadang gagal.

## Screenshot dan rekaman

Screenshot ada di [`screenshots/dashboard/`](screenshots/dashboard/). Semuanya data fiktif, peran ANALIS kecuali
disebut lain, mode mock pukul 08.05 WIB, dan dikompres lossless (oxipng). Nomor ganjil diambil di 1440x900, nomor
genap di 1024x768.

| No | Berkas | Keterangan |
|---|---|---|
| 01–02 | `01-ramai-1440.png`, `02-ramai-1024.png` | `dashboard_ramai`: nilai kritis lewat batas dengan "Detail belum tersedia", layanan interfacing mati, QC belum diinput, antrean terbanyak di Hasil belum diisi. |
| 03–04 | `03-ramai-rinci-1440.png`, `04-ramai-rinci-1024.png` | `dashboard_ramai_rinci`: rincian kasus (pemeriksaan, RM, ruang, menit), nilai kritis hari ini, pasien kemarin dari backend. |
| 05–06 | `05-banyak-kritis-1440.png`, `06-banyak-kritis-1024.png` | `dashboard_banyak_kritis`: beberapa nilai kritis digabung, antrean seri. |
| 07–08 | `07-aman-1440.png`, `08-aman-1024.png` | `dashboard_aman`: "Tidak ada yang perlu ditindak". |
| 09–10 | `09-galat-sebagian-1440.png`, `10-galat-sebagian-1024.png` | `dashboard_galat_sebagian`: `/alat/status` gagal, alat terputus. |
| 11 | `11-admin-ramai-1440.png` | ADMIN: tombol "Lihat", bukan "Laporkan sekarang". |
| 12 | `12-dokter-pk-ramai-1024.png` | DOKTER_PK: tanpa "Registrasi pasien". |
| 13–14 | `13-dokter-pk-alur-1440.png`, `14-dokter-pk-alur-1024.png` | DOKTER_PK, alur sampel: dua tahap pertama teks biasa, tiga tahap lain bertanda "Buka daftar". |
| 15–16 | `15-menu-kritis-wa-menyala-1440.png`, `16-menu-kritis-wa-menyala-1024.png` | Flag kritis-wa menyala: lencana kritis di menu Nilai kritis, Hasil hanya revisi, titik Alat lab. |
| 17–18 | `17-menu-kritis-wa-mati-1440.png`, `18-menu-kritis-wa-mati-1024.png` | Flag kritis-wa mati: lencana kritis tetap di Hasil, tanpa menu Nilai kritis. |
| 19–20 | `19-memuat-1440.png`, `20-memuat-1024.png` | Keadaan memuat: kerangka tiap bagian. |
| 21–22 | `21-gagal-dimuat-1440.png`, `22-gagal-dimuat-1024.png` | `/laporan/dashboard` gagal: "Gagal memuat bagian ini." dan "Coba lagi" di tiap bagian, banner tampil utuh. |
| 23–24 | `23-sebelum-fitur-analis-1440.png`, `24-sebelum-fitur-analis-1024.png` | Dashboard **sebelum** fitur ini (commit `4fd8d87`). Pembanding piksel e2e flag mati sampai audit tata letak 29-12-2026; sekarang arsip. Jangan ditimpa. |
| 25–26 | `25-flag-mati-tata-letak-analis-1440.png`, `26-flag-mati-tata-letak-analis-1024.png` | Pembanding piksel e2e flag mati sejak audit tata letak: isi Dashboard sama dengan 23–24; banner menjadi satu jalur chip (T-01) dan menu lebih rapat di 1024x768 (T-02). |

Rekaman ada di `frontend/docs/screenshots/_rekaman/`. Folder ini diabaikan git dan tidak ikut repo. Rekaman dibuat
dengan screencast Chrome dan `ffmpeg`:

- `dashboard-ramai-laporkan-sekarang.webm` / `.gif` (6,5 detik): dashboard ramai, lalu "Laporkan sekarang", lalu
  halaman Nilai kritis. Halaman tujuan memakai data mock kritis-wa (2 kasus fiktif), jadi jumlahnya berbeda dari
  dashboard.
