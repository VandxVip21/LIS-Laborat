# Changelog frontend

Perubahan yang terlihat pengguna atau memengaruhi seluruh aplikasi. Terbaru di atas.

## Belum dirilis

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
