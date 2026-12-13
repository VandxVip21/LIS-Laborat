# Dokumentasi LIS Interface

Repo ini berisi dua bagian: service Node.js yang menerima hasil dari alat laboratorium (ASTM dan HL7) lalu menulisnya ke database LIS (dokumen 1–7), dan aplikasi web LIS dengan backend Python dan frontend Vue, termasuk layanan interfacing alat yang menulis ke database aplikasi web (dokumen 8–12). Ringkasan singkat ada di [README utama](../README.md). Folder ini berisi penjelasan lengkapnya.

| No | Dokumen | Isi | Pembaca |
|---|---|---|---|
| 1 | [Gambaran umum & arsitektur](01-gambaran-umum.md) | Komponen, alur data dari alat ke tabel `hasil`, siklus status | Semua |
| 2 | [Instalasi & menjalankan](02-instalasi.md) | Produksi, lingkungan uji dengan Docker, PM2, uji otomatis, simulator | IT / developer |
| 3 | [Konfigurasi & menambah alat](03-konfigurasi.md) | `.env`, tabel `alat`, mapping kode, langkah menyambungkan alat baru | IT / teknisi |
| 4 | [Protokol](04-protokol.md) | ASTM E1381/E1394, HL7 MLLP, host query, batasan | Developer |
| 5 | [Database](05-database.md) | Tabel yang dibaca/ditulis service, hak akses user, zona waktu | Developer / DBA |
| 6 | [Troubleshooting](06-troubleshooting.md) | Gejala umum dan cara menelusurinya | IT / teknisi |
| 7 | [Fitur dashboard & laporan](07-dashboard-laporan.md) | Rancangan dashboard laporan beserta sumber datanya | Kepala lab, manajemen, developer |
| 8 | [Aplikasi web LIS](08-aplikasi-web.md) | Menjalankan backend dan frontend, peran dan hak akses, alur kerja harian dari registrasi sampai cetak hasil, aturan nilai kritis dan koreksi | Petugas lab, IT / developer |
| 9 | [Memasang di server produksi](09-deploy-produksi.md) | Deploy key server, `.env`, peran database `lis_app`, systemd, HTTPS, backup terenkripsi, uji restore, pembaruan versi | IT |
| 10 | [Pengendalian internal dan SOP](10-pengendalian-dan-sop.md) | Matriks akses, pengendalian yang ditegakkan aplikasi, SOP per prosedur, retensi data, daftar uji penerimaan (UAT) | Kepala lab, admin lab, auditor |
| 11 | [Menyambungkan alat lab](11-interfacing-alat.md) | Profil alat (Sysmex, Mindray, Erba, Maglumi), setelan koneksi, mapping, aturan akurasi, menindaklanjuti pesan, simulator, uji sebelum dipakai | Teknisi / TI, admin lab |
| 12 | [Inventory laboratorium](12-inventory.md) | Stok reagen dan BMHP per lot/ED, pemakaian otomatis dari hasil alat, tabung, dan QC, buka vial, log suhu, permintaan, penerimaan, opname, pemusnahan, laporan, peran koordinator dan admin logistik | Koordinator lab, analis, admin logistik, IT |
| | [`sql/dashboard-laporan.sql`](sql/dashboard-laporan.sql) | Query siap pakai untuk setiap fitur dashboard (D1–D17) | Developer / DBA |
| | [`images/`](images/) | Screenshot uji coba nyata: log service, simulator, isi tabel, hasil query dashboard, uji otomatis, mockup dashboard, layar aplikasi web (`web-*.png`) | Semua |
| | [`mockup/dashboard-operasional.html`](mockup/dashboard-operasional.html) | Sumber mockup tab Operasional (halaman statis) | Developer / desainer |
| | [`tools/screenshots/`](tools/screenshots/README.md) | Skrip untuk membuat ulang semua gambar dari program yang sungguhan dijalankan | Developer |

![Mockup dashboard laboratorium, tab Operasional](images/mockup-dashboard-operasional.png)

## Batas cakupan repo ini

Aplikasi web LIS (dokumen 8) menangani input order, sampling, penerimaan sampel, input dan verifikasi/validasi hasil, pelaporan nilai kritis, QC harian dengan aturan Westgard, penyimpanan sampel, dan cetak hasil ber-QR, dengan database PostgreSQL. Hasil dari analyzer masuk lewat layanan interfacing Python di backend yang sama (dokumen 11). Service Node.js di dokumen 1–6 adalah versi awal yang menulis ke MySQL; perilakunya menjadi patokan uji layanan Python, dan tidak perlu dijalankan bersama aplikasi web. Dashboard menyusul.

Dashboard laporan pada dokumen 7 adalah **rancangan**: belum ada kodenya. Query di `sql/dashboard-laporan.sql` sudah diuji ke skema `sql/00_lis_schema.sql` dan bisa dijadikan dasar implementasinya.
