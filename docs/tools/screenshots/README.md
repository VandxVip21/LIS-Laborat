# Membuat ulang gambar dokumentasi

Semua gambar di [`docs/images/`](../../images/) dibuat dari keluaran program yang sungguhan dijalankan. Tidak ada teks yang diketik ulang. Buat ulang gambar setelah ada perubahan pada log, simulator, skema, atau query dashboard.

| File | Tugas |
|---|---|
| `capture.sh` | Mereset database uji, menjalankan uji unit, service, simulator (ASTM, HL7, barcode tak dikenal), query tabel, query dashboard, lalu uji E2E. Keluarannya disimpan sebagai teks |
| `render.js` | Mengubah teks itu menjadi gambar bergaya jendela terminal, lalu memotret [`docs/mockup/dashboard-operasional.html`](../../mockup/dashboard-operasional.html) |

## Kebutuhan

- Container uji `lis-mysql-dev` beserta user `lis_interface` dan `lis_test` sesuai [02-instalasi.md](../../02-instalasi.md#lingkungan-uji-dengan-docker), dan user baca-saja untuk dashboard:
  ```bash
  docker exec lis-mysql-dev mysql -uroot -pdevroot -e "
  CREATE USER 'lis_dashboard'@'%' IDENTIFIED WITH mysql_native_password BY 'devdash';
  GRANT SELECT ON lis.* TO 'lis_dashboard'@'%';"
  ```
- Port 5100 dan 5200 kosong (hentikan service lain yang sedang jalan).
- `google-chrome` atau Chromium (atur `CHROME=chromium` bila namanya berbeda) dan ImageMagick 7 (`magick`).

## Menjalankan

```bash
OUT=/tmp/lis-docs-capture bash docs/tools/screenshots/capture.sh
node docs/tools/screenshots/render.js /tmp/lis-docs-capture docs/images
```

> `capture.sh` menghapus dan membuat ulang database `lis` **di dalam container `lis-mysql-dev` saja**. Skrip menolak jalan bila container itu tidak ada. Uji E2E di akhir skrip juga mengubah data uji.

Mockup dashboard adalah halaman HTML statis yang angkanya disalin manual dari hasil query. Bila data uji berubah, perbarui angkanya di HTML sebelum memotret ulang.
