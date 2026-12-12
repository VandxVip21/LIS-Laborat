# Dokumentasi LIS Interface

Service Node.js yang menerima hasil dari alat laboratorium (ASTM dan HL7) lalu menulisnya ke database LIS. Ringkasan singkat ada di [README utama](../README.md). Folder ini berisi penjelasan lengkapnya.

| No | Dokumen | Isi | Pembaca |
|---|---|---|---|
| 1 | [Gambaran umum & arsitektur](01-gambaran-umum.md) | Komponen, alur data dari alat ke tabel `hasil`, siklus status | Semua |
| 2 | [Instalasi & menjalankan](02-instalasi.md) | Produksi, lingkungan uji dengan Docker, PM2, uji otomatis, simulator | IT / developer |
| 3 | [Konfigurasi & menambah alat](03-konfigurasi.md) | `.env`, tabel `alat`, mapping kode, langkah menyambungkan alat baru | IT / teknisi |
| 4 | [Protokol](04-protokol.md) | ASTM E1381/E1394, HL7 MLLP, host query, batasan | Developer |
| 5 | [Database](05-database.md) | Tabel yang dibaca/ditulis service, hak akses user, zona waktu | Developer / DBA |
| 6 | [Troubleshooting](06-troubleshooting.md) | Gejala umum dan cara menelusurinya | IT / teknisi |
| 7 | [Fitur dashboard & laporan](07-dashboard-laporan.md) | Rancangan dashboard laporan beserta sumber datanya | Kepala lab, manajemen, developer |
| | [`sql/dashboard-laporan.sql`](sql/dashboard-laporan.sql) | Query siap pakai untuk setiap fitur dashboard (D1–D17) | Developer / DBA |
| | [`images/`](images/) | Screenshot uji coba nyata: log service, simulator, isi tabel, hasil query dashboard, uji otomatis, mockup dashboard | Semua |
| | [`mockup/dashboard-operasional.html`](mockup/dashboard-operasional.html) | Sumber mockup tab Operasional (halaman statis) | Developer / desainer |
| | [`tools/screenshots/`](tools/screenshots/README.md) | Skrip untuk membuat ulang semua gambar dari program yang sungguhan dijalankan | Developer |

![Mockup dashboard laboratorium, tab Operasional](images/mockup-dashboard-operasional.png)

## Batas cakupan repo ini

Repo ini **hanya** berisi service interfacing alat. Bagian LIS lain yang disebut di dokumen ini, seperti input order, sampling, verifikasi/validasi hasil, pelaporan nilai kritis, QC, cetak hasil, dan dashboard, dikerjakan aplikasi web LIS yang **tidak ada di repo ini**. Keduanya berbagi database `lis` yang sama.

Dashboard laporan pada dokumen 7 adalah **rancangan**: belum ada kodenya. Query di `sql/dashboard-laporan.sql` sudah diuji ke skema `sql/00_lis_schema.sql` dan bisa dijadikan dasar implementasinya.
