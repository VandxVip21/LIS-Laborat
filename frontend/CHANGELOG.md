# Changelog frontend

Perubahan yang terlihat pengguna atau memengaruhi seluruh aplikasi. Terbaru di atas.

## Belum dirilis

### Dashboard menjadi halaman awal: serah terima shift

Setelah masuk, semua peran yang menangani pasien (Admin, Sampling, Analis, Dokter PK, Kasir, Koordinator) membuka
**Dashboard**, yang kini menampilkan pasien yang belum selesai, dikelompokkan per tahap (menunggu sampling, belum
diterima lab, menunggu isi hasil, sedang diproses, menunggu validasi dokter, belum lunas). Tahap milik peran yang
sedang masuk tampil paling atas. Menu Dashboard pindah ke kelompok baru "Beranda" di urutan teratas. Logistik tetap
membuka Inventory. Masalah yang diketahui: label CITO bisa menimpa nama pasien bila nomor lab lebih dari 10
karakter (`docs/issues/dashboard-cito-menimpa-nama.md`).

### Fitur baru (di balik flag, mati secara bawaan): nilai kritis dan validasi dokter via WhatsApp

**Tidak ada perubahan yang terlihat di build biasa.** Layar baru hanya aktif bila build memakai
`VITE_FITUR_KRITIS_WA=true` (setelah backend siap) atau di mode demo `npm run dev:mock`. Selama flag mati, dialog
"Lapor nilai kritis" lama di halaman Hasil tetap satu-satunya jalur dan tidak ada panggilan ke endpoint baru.
Backend untuk fitur ini belum ada di repo; kebutuhannya ada di `docs/api-requests.md` dan pemetaannya di
`docs/api-mapping-wa.md`.

Bila flag menyala:

- **Alarm nilai kritis** untuk Analis dan Koordinator: modal berbunyi di semua halaman yang tidak bisa ditutup
  dengan Esc, antrean bila ada beberapa kasus, tombol "Tangani", dan formulir laporan yang mewajibkan tindakan,
  nama penerima, dan read-back. Eskalasi membunyikan alarm lagi dengan arahan menelepon Dokter PK. Banner
  "Aktifkan suara" karena browser memblokir suara sampai ada klik.
- **Banner ringkas tanpa bunyi** untuk Admin dan Dokter PK.
- **Halaman baru "Nilai kritis"** (`/nilai-kritis`, menu Analitik): semua nilai kritis hari ini dengan status dan
  jejak waktu. Dokter PK bisa "Tangani dan lapor" dari sini lewat dialog biasa (tanpa alarm).
- **Panel "Validasi dokter lewat WhatsApp"** di tab "Perlu validasi" halaman Hasil: status kiriman dan balasan
  dokter per permintaan, riwayat WhatsApp, arahan telepon bila gagal. Tombol "Kirim ulang" dan "Kirim ke dokter
  cadangan" hanya untuk Analis dan Koordinator.
- **Panel "Catatan dokter (WhatsApp)"** di detail hasil order.
- **Halaman dokter** `/validasi/:token` untuk HP (entri HTML kedua `validasi.html`): hasil dan panel untuk
  membalas WhatsApp (`SETUJU <kode>`, `ULANG <kode> <alasan>`, `CATATAN`, `TERIMA`). Tanpa tombol keputusan; dokter
  memutuskan lewat balasan WhatsApp yang dibaca backend. Keluar otomatis setelah 10 menit tidak aktif.
  **Tahap uji coba (hanya data dummy):** hasil langsung dibuka tanpa OTP dengan label "Mode uji coba"; OTP aktif
  lagi bila API mengirim `otp_required: true`. Sebelum data pasien asli, OTP atau pengaman tautan wajib ada.

Untuk pengembang:

- Dependensi baru: `@tanstack/vue-query`; dev: `msw`, `@axe-core/playwright`, dan `@jsquash/oxipng` (kompres PNG
  dokumentasi tanpa kehilangan kualitas). `public/mockServiceWorker.js` dibuang dari hasil build biasa.
- Rekaman demo (GIF/webm) tidak disimpan di git; salinan lokal ada di `docs/screenshots/_rekaman/` dan akan dibagikan
  lewat GitHub Release. Abaikan folder itu di `.gitignore` lokal Anda (file `.gitignore` tidak di-track di repo ini).
- Skrip baru `npm run typecheck`, `npm test` (vitest), `npm run dev:mock`, dan `npm run test:e2e` (45 test end-to-end tanpa backend, config
  `playwright.kritis-wa.config.ts`). `playwright.config.ts` lama hanya ditambah `testIgnore: 'kritis-wa/**'`.
- `npm run typecheck` ikut memeriksa `e2e/kritis-wa/` lewat `tsconfig.e2e.json`.
- Di produksi perlu rewrite Caddy `/validasi/*` ke `validasi.html` sebelum flag dinyalakan.

Dokumen lengkap, panduan demo, dan checklist go-live: `docs/features/nilai-kritis-validasi-wa.md`.

### Perubahan global: kontras warna teks (aksesibilitas)

Tiga token warna di `src/styles/tokens.css` digelapkan sedikit supaya semua teks memenuhi WCAG 2.1 AA
(rasio kontras minimal 4,5:1 untuk teks biasa). Perubahan ini berlaku di **semua halaman LIS**, bukan hanya di fitur
tertentu: teks abu-abu keterangan, teks dan label merah (CITO, flag HH/LL, nilai kritis, galat), dan teks hijau
(Lunas, Selesai, Disetujui) tampil sedikit lebih gelap. Tata letak, ukuran, dan arti warna tidak berubah.

Ditemukan oleh pemeriksaan otomatis axe-core di test e2e fitur nilai kritis
(`npm run test:e2e`, berkas `e2e/kritis-wa/a11y.spec.ts`), yang sekarang ikut menjaga agar kontras tidak turun lagi.

| Token | Dipakai untuk | Lama | Baru | Rasio lama | Rasio baru |
|---|---|---|---|---|---|
| `--ink-3` | teks keterangan abu-abu (`.redup`, sub-baris tabel, label kecil, flag N) | `#75837f` | `#606d6a` | 3,43–3,96:1 | 4,68–5,39:1 |
| `--critical` | teks merah dan latar label merah bertulisan putih | `#dc3c3d` | `#c93334` | 3,83–4,41:1 (teks putih di atasnya 4,41:1) | 4,55–5,24:1 (teks putih di atasnya 5,24:1) |
| `--good` | teks hijau | `#0a8f1f` | `#087a1a` | 3,67–4,23:1 | 4,78–5,51:1 |

Rentang rasio dihitung terhadap semua latar yang dipakai bersama token itu: putih (`--surface`), `--page`,
`--steel-bg`, `--critical-bg`, `--warning-bg`, dan `--good-bg`. Nilai terendah ada di latar `--steel-bg`.

Perbandingan sebelum/sesudah di tiga halaman (daftar order, input hasil, dashboard; data fiktif):
`docs/screenshots/a11y-token/` (`*-sebelum.png` dan `*-sesudah.png`). Gambar "sebelum" dibuat dengan menimpa tiga token
itu kembali ke nilai lama; bagian lain halaman identik.

Catatan: screenshot di manual pengguna dan di dokumentasi fitur yang diambil sebelum perubahan ini masih memakai warna
lama. Bedanya tipis dan tidak mengubah isi panduan.
