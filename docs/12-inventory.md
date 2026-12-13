# 12. Inventory laboratorium

Modul inventory mencatat reagen, kontrol, kalibrator, BMHP, rapid test, bahan kimia, media,
kertas thermal, dan label. Stok berkurang otomatis saat hasil pasien, tabung, dan QC tercatat di LIS.
Modul ini dibangun di dalam aplikasi LIS yang sudah ada (FastAPI + PostgreSQL + Vue), jadi
memakai login, peran, audit log, dan transaksi database yang sama.

## Rencana

| Tahap | Isi |
|---|---|
| a. Database | Migrasi `0010_inventory`: 20 tabel `inv_*`, peran KOORDINATOR dan LOGISTIK, pemicu kartu stok hanya-tambah. Model SQLAlchemy di `lis/models/inventory.py`. Data contoh di `seed_inventory`. |
| b. Service stok | `lis/services/inventory/stok.py`: satu-satunya tempat yang mengubah `inv_batch.qty`. FEFO, kunci baris (`FOR UPDATE`), satu baris `inv_mutasi` per batch, kekurangan ke `inv_pemakaian_tertunda`. |
| c. Integrasi otomatis | `lis/services/inventory/otomatis.py` dipanggil dari service hasil (manual dan alat), spesimen, dan QC. Dijalankan di savepoint sendiri sehingga galat inventory tidak pernah menggagalkan penyimpanan hasil. |
| d. Halaman | Menu "Inventory" di sidebar dengan sub-menu: dashboard, stok, buka vial, pemakaian & pindah, permintaan, penerimaan, opname, pemusnahan, log suhu, laporan, master. |
| e. Laporan dan cetak | Laporan dengan ekspor Excel (openpyxl) dan halaman cetak (simpan sebagai PDF dari browser): label batch, label buka vial, berita acara pemusnahan, rekap log suhu bulanan. |

Penjadwal harian memakai perintah `lis inventory harian` yang dijalankan systemd timer
(pengganti Laravel scheduler). Test memakai pytest seperti modul lain.

## Keputusan desain

Bagian yang tidak diatur spesifikasi, diputuskan sebagai berikut:

- **Lokasi kerja alat.** Tabel `alat` tidak boleh diubah, jadi lokasi kerja alat disimpan di
  `inv_lokasi_alat`. Pemakaian dari alat mengambil stok hanya dari lokasi yang ditautkan ke alat itu.
  Pemakaian tanpa alat (input manual, tabung, rapid test) mengambil dari lokasi yang ditandai
  `lokasi_kerja`. Stok di gudang tidak pernah terpotong otomatis: pindahkan dulu ke lokasi kerja.
- **Kirim ulang vs run ulang.** Setiap hasil dari alat diberi "tanda run": waktu pemeriksaan yang
  dikirim alat, atau bila alat tidak mengirim waktu, sidik nilai semua parameter pada spesimen itu.
  Tanda run yang sudah pernah tercatat berarti pesan dikirim ulang dan tidak memotong stok.
  Tanda run baru pada hasil yang sudah terisi dicatat sebagai `PAKAI_RERUN`.
  Run ulang tanpa waktu dari alat dengan nilai yang persis sama tidak bisa dibedakan dari kirim ulang.
- **Kunci idempoten.** Setiap pemotongan otomatis menulis satu baris `inv_pemakaian_otomatis`
  dengan kunci unik (jenis, aturan, hasil/order item/spesimen/QC, tanda run).
  Kunci yang sudah ada berarti peristiwa itu sudah pernah memotong stok.
- **Tabung (PER_SPESIMEN).** Dipotong sekali per baris `spesimen` saat tabung diterima, atau saat
  tabung yang belum diterima ditolak. Pengambilan ulang membuat baris spesimen baru, jadi ikut memotong.
- **QC.** Setiap baris `qc_hasil` menerapkan aturan `PER_QC_RUN` (material kontrol) dan aturan
  `PER_PARAMETER` (reagen) untuk pemeriksaan dan alat material itu, sebagai `PAKAI_QC`.
  Untuk kontrol hematologi yang satu kali run menghasilkan banyak parameter, pasang aturan
  `PER_QC_RUN` hanya pada satu parameter wakil (mis. HGB).
- **Rantai dingin dan COA.** `inv_barang.suhu_simpan` bernilai `RUANG`, `DINGIN` (2–8 °C), atau `BEKU`.
  Barang `DINGIN`/`BEKU` wajib suhu terima dalam rentang. Kategori dengan `wajib_coa` (reagen, kontrol,
  kalibrator) wajib ada COA. Barang yang gagal cek tidak bisa berstatus DITERIMA: KARANTINA atau DITOLAK.
- **Vial dibuka.** Kedaluwarsa setelah buka = min(ED lot, tanggal buka + stabilitas). Vial yang lewat masa
  stabil ditandai KADALUARSA oleh penjadwal; sisa isinya dicatat dibuang lewat pemakaian manual.
- **Peran.** KOORDINATOR mendapat semua akses ANALIS di LIS ditambah fitur kepala ruang inventory.
  LOGISTIK hanya membuka menu inventory.
- **Opname.** Jumlah sistem difoto saat lembar hitung dibuat. Saat disetujui, selisih dibukukan sebagai
  `PENYESUAIAN`, dan pemakaian tertunda barang di lokasi itu ditutup karena sudah tercermin di hitungan fisik.
