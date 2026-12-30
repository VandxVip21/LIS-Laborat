# Dashboard: label CITO menimpa nama pasien di "Pasien belum selesai"

| | |
|---|---|
| Ditemukan | 21-12-2026, saat mengambil screenshot perubahan kontras warna (`docs/screenshots/a11y-token/dashboard-*.png`) |
| Halaman | `/dashboard`, panel "Pasien belum selesai" (serah terima shift) |
| Komponen | `src/components/PasienBelumSelesai.vue` |
| Dampak | Tampilan. Nama pasien tertutup label CITO bila no. lab lebih dari 10 karakter |
| Status | **Terbuka, belum diperbaiki** (sengaja; hanya dicatat) |
| Tidak terkait | Fitur nilai kritis/WhatsApp dan perubahan token warna. Masalah ini sudah ada sebelum keduanya: screenshot "sebelum" dengan warna lama juga menunjukkannya |

## Yang terlihat

Di kolom "No. lab", label merah **CITO** ditulis tepat setelah nomor lab pada baris yang sama. Bila nomor lab
panjang, label itu keluar dari kolom dan tertumpuk di atas nama pasien di kolom sebelahnya. Teks di kedua kolom
jadi tidak terbaca, padahal ini justru baris prioritas CITO.

![Potongan tabel: dua baris teratas tertimpa, dua baris bawah normal](img/dashboard-cito-potongan.png)

Halaman penuh (1440x900, peran Analis, data fiktif, semua API di-stub):

![Dashboard dengan panel Pasien belum selesai](img/dashboard-cito-halaman.png)

Juga terlihat di `../screenshots/a11y-token/dashboard-sesudah.png` dan `dashboard-sebelum.png` (baris
`LAB-CONTOH-0005`).

## Hasil ukur

Diukur di Chrome, viewport 1440 dan 1280 (hasil sama, karena lebar kolom memakai `rem`). Font 15 px. Lebar kolom
No. lab 143 px, ruang isi sampai x=445, isi kolom Pasien mulai di x=460.

| No. lab | Panjang | Prioritas | Ujung kanan teks | Melewati kolom | Menimpa nama |
|---|---|---|---|---|---|
| `2612210041` | 10 | Rutin | 405 | tidak (sisa 48 px) | tidak |
| `2612210042` | 10 | CITO | 443 | tidak (**sisa 2 px**) | tidak |
| `LAB-CONTOH-0005` | 15 | CITO | 493 | 41 px | **ya** |
| `LABCONTOH-2612210046` | 20 | CITO | 540 | 88 px | **ya** |

Nomor lab dari backend berformat `YYMMDDnnnn` (10 digit, `services/penomoran.format_no_lab`), sedangkan kolom di
database `String(20)`. Artinya:

- **Dengan data produksi saat ini** label CITO masih muat, tetapi hanya dengan sisa 2 px. Perbedaan kecil sudah
  cukup untuk membuatnya menimpa: render font di Windows, zoom halaman yang tidak bulat, atau nomor urut harian
  di atas 9999 (11 digit).
- **Dengan data contoh, demo, atau impor** yang nomor labnya lebih panjang, label pasti menimpa nama.

## Penyebab

```html
<td class="nowrap">
  <RouterLink ...>{{ o.no_lab }}</RouterLink>
  <span v-if="o.prioritas === 'CITO'" class="cito"> CITO</span>
</td>
```

- Tabel memakai `table-layout: fixed` dengan kolom No. lab selebar tetap `9.5rem` (sengaja, supaya kolom semua
  tahap sejajar).
- Sel memakai `white-space: nowrap`, jadi nomor lab dan label tidak boleh pindah baris.
- Tidak ada `overflow` pada sel, jadi isi yang lebih lebar dari kolom tetap digambar melewati batasnya, di atas
  kolom berikutnya.

Halaman Daftar order (`/order`) tidak mengalami ini karena isi kolomnya boleh pindah baris dan label CITO punya
tempat sendiri (lihat `../screenshots/a11y-token/order-sesudah.png`).

## Usulan perbaikan

Pilihan yang disarankan: **1**. Semua pilihan hanya mengubah `PasienBelumSelesai.vue`.

1. **Label CITO di baris sendiri, di bawah nomor lab** (disarankan). Ubah span menjadi blok kecil, mis.
   `<span class="cito tanda-cito">CITO</span>` dengan `display: block`, dan biarkan nomor lab tetap `nowrap`.
   Kolom tetap 9.5rem dan sejajar antar tahap; tinggi baris tidak bertambah karena kolom Pasien sudah dua baris
   (nama + No. RM). Untuk nomor lab yang lebih panjang dari kolom, tambahkan `overflow: hidden;
   text-overflow: ellipsis` pada tautan nomor lab dan `title` berisi nomor lengkap, supaya tidak pernah menimpa
   kolom lain.
2. **Lebarkan kolom No. lab** menjadi sekitar 11rem. Paling sedikit perubahan, tetapi hanya menunda masalah: nomor
   lab 20 karakter tetap menimpa, dan ruang untuk Pemeriksaan berkurang.
3. **Pindahkan CITO ke kolom Pasien** sebagai tanda di depan nama. Paling terlihat, tetapi mengubah pola yang
   dipakai halaman lain (CITO selalu di dekat nomor lab) dan kolom Pasien juga bisa penuh oleh nama panjang.
4. **Hanya `overflow: hidden` pada sel.** Mencegah tumpang tindih, tetapi label CITO bisa terpotong dan hilang,
   padahal itu informasi terpenting di baris. Tidak disarankan.

Test yang perlu ditambahkan bersama perbaikan: unit test komponen yang memastikan label CITO dirender untuk
prioritas CITO, dan pemeriksaan visual (Playwright) bahwa ujung kanan isi kolom No. lab tidak melewati batas kolom
untuk nomor lab 10 dan 20 karakter.

## Cara mereproduksi

1. Siapkan order berprioritas CITO yang belum selesai dengan nomor lab lebih dari 10 karakter (data contoh).
2. Buka `/dashboard` sebagai Analis.
3. Lihat panel "Pasien belum selesai", kolom No. lab baris CITO.

Screenshot di atas dibuat dengan skrip Playwright yang men-stub semua API (`/auth/saya`, `/order?tanggal=`,
`/laporan/dashboard`, peringatan) dengan data fiktif; tidak memakai backend atau database.
