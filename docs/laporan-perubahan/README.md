# Laporan perubahan

Satu folder per perubahan: `YYYY-MM-DD_nama-singkat/` berisi `LAPORAN.md` dan `screenshot/`. Laporan ditulis untuk
peninjau PR dan pengembang backend: apa yang berubah, hasil test, keputusan yang diambil beserta alasannya, risiko,
rollback, dan langkah deploy. Semua data di laporan dan screenshot adalah data fiktif.

| Tanggal | Laporan | Branch | Ringkas |
|---|---|---|---|
| 29-12-2026 | [Nomor WhatsApp akun Dokter PK](2026-12-29_dokter-no-wa/LAPORAN.md) | `feature/dokter-no-wa` | Kolom `users.no_wa` (migrasi 0013, unik, khusus Dokter PK), isian di halaman Pengguna |
| 29-12-2026 | [Tata letak: notifikasi, form, dan tabel](2026-12-29_tata-letak/LAPORAN.md) | `fix/tata-letak` | 12 temuan audit QA 27-12-2026: jalur notifikasi satu baris, dialog berkaki tetap, tabel tanpa kata terpatah, QC dan inventory tidak melebar di 1024 px |
