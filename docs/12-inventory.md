# 12. Inventory laboratorium

Modul inventory mencatat reagen, kontrol, kalibrator, BMHP, rapid test, bahan kimia, media,
kertas thermal, dan label per lot dan tanggal kedaluwarsa (ED). Stok berkurang otomatis saat hasil pasien,
tabung, dan QC tercatat di LIS, jadi petugas tidak perlu mencatat pemakaian harian satu per satu.
Modul ini ada di dalam aplikasi web LIS yang sama (FastAPI + PostgreSQL + Vue): login, peran, audit log,
dan transaksi database dipakai bersama.

Prinsip yang dijaga di semua bagian:

- **Hasil pasien tidak pernah tertahan oleh stok.** Bila stok di sistem kurang, hasil tetap tersimpan dan
  kekurangannya dicatat sebagai *pemakaian tertunda*.
- **Stok tidak pernah minus.** Semua perubahan jumlah lewat satu service yang mengunci baris batch.
- **Kartu stok hanya bisa ditambah.** Tabel `inv_mutasi` dijaga pemicu database (dan `REVOKE` untuk
  `lis_app` di produksi). Koreksi dicatat sebagai penyesuaian opname, tidak menimpa baris lama.
- **Satu peristiwa, satu potongan.** Pesan alat yang dikirim ulang tidak memotong stok dua kali.

![Ringkasan inventory](images/web-inventory.png)

## Peran dan akses

Dua peran baru ditambahkan. Peran lama tidak berubah.

| Peran | Nama di layar | Akses |
|---|---|---|
| `KOORDINATOR` | Koordinator lab | Semua akses `ANALIS` di LIS, ditambah fungsi kepala ruang inventory |
| `LOGISTIK` | Admin logistik | Hanya menu Inventory: stok, permintaan, penerimaan, pindah lokasi, laporan nilai persediaan |

| Bagian | ADMIN | KOORDINATOR | ANALIS | LOGISTIK |
|---|---|---|---|---|
| Ringkasan, stok, kartu stok | ya | ya | ya | ya |
| Buka vial, pemakaian manual, template harian | ya | ya | ya | |
| Pindah lokasi | ya | ya | ya | ya |
| Log suhu | ya | ya | ya | |
| Opname: buat dan isi | ya | ya | ya | |
| Opname: setujui | ya | ya | | |
| Permintaan: buat draf, tandai dikirim | ya | ya | | ya |
| Permintaan: ajukan, setujui, tolak | ya | ya | | |
| Penerimaan barang | ya | ya | | ya |
| Lepas karantina | ya | ya | | |
| Pemusnahan dan berita acara | ya | ya | | |
| Saran pemesanan | ya | ya | | |
| Laporan | ya | semua | | nilai persediaan |
| Pengaturan (master barang, aturan, lokasi, supplier, kategori) | ya | ya | | |

Akun dibuat dari menu Pengguna (ADMIN) atau `lis buat-user <username> "<nama>" --peran KOORDINATOR`.

## Halaman

Menu **Logistik lab → Inventory** di sidebar. Angka pada menu adalah jumlah peringatan: stok di bawah minimum,
batch ED ≤ 30 hari, sesi log suhu wajib yang belum diisi hari ini, dan pemakaian tertunda (merah bila ada).

| Tab | Isi |
|---|---|
| Ringkasan | Peringatan hari ini, stok di bawah minimum, batch ED ≤ 90 hari, log suhu kosong, vial yang hampir habis masa stabil, pemakaian tertunda, grafik nilai pemakaian 6 bulan (dipakai vs terbuang) |
| Stok | Per batch atau per barang, filter lokasi/status, cari atau scan kode batch, kartu stok, cetak label batch, lepas karantina |
| Buka vial | Scan label batch, catat vial dibuka, cetak label vial berisi tanggal buka dan batas stabil, tandai habis |
| Pemakaian | Template harian per alat (start-up, maintenance), pemakaian manual dengan alasan, pindah lokasi |
| Log suhu | Kisi lokasi × sesi (pagi dan sore wajib). Suhu di luar rentang wajib disertai tindakan. Cetak rekap bulanan |
| Permintaan | Saran pemesanan dari stok minimum dan rata-rata pemakaian, draf → diajukan → disetujui → dikirim |
| Penerimaan | Terima barang per lot/ED dengan cek suhu terima, kemasan, dan COA. Gagal cek masuk karantina atau ditolak |
| Opname | Lembar hitung per lokasi, isi jumlah fisik, ajukan, setujui. Selisih dibukukan sebagai `PENYESUAIAN` |
| Pemusnahan | Pilih batch kedaluwarsa atau rusak, isi saksi dan metode, cetak berita acara |
| Laporan | Tampilkan, unduh Excel, atau cetak/simpan PDF |
| Pengaturan | Master barang, aturan pemakaian (dengan simulasi), template harian alat, lokasi dan alat yang memakai lokasi itu, supplier, kategori |

Halaman cetak (dibuka di tab baru, dicetak dari browser):

| Halaman | Alamat |
|---|---|
| Label batch (barcode kode batch) | `/cetak/inventory/label/<kode>` |
| Label vial dibuka | `/cetak/inventory/vial/<id>` |
| Berita acara pemusnahan | `/cetak/inventory/berita-acara/<id>` |
| Rekap log suhu bulanan | `/cetak/inventory/suhu/<lokasi_id>/<YYYY-MM>` |
| Laporan | `/cetak/inventory/laporan/<jenis>?dari=…&sampai=…` |

Ukuran label mengikuti pengaturan `label_lebar_mm` dan `label_tinggi_mm` yang sama dengan label tabung.

## Pemakaian otomatis

Aturan pemakaian (Pengaturan → Aturan pemakaian) menghubungkan barang dengan peristiwa di LIS. Satu aturan
punya basis, jumlah per peristiwa dalam satuan pakai, dan opsional pemeriksaan dan alat.

| Basis | Kapan memotong | Contoh |
|---|---|---|
| `PER_PARAMETER` | Sekali per hasil pemeriksaan yang terisi | Reagen glukosa 1 tes per hasil GDS |
| `PER_PANEL` | Sekali per item order panel, bukan per parameter anaknya | Strip urin 1 per order urinalisis |
| `PER_SAMPEL_ALAT` | Sekali per sampel per alat, berapa pun parameter yang dikirim | Diluent 28 ml dan lyse 1 ml per sampel di Sysmex |
| `PER_SPESIMEN` | Sekali per tabung saat diterima di lab (atau ditolak sebelum diterima) | Tabung EDTA 3 ml, tabung serum 5 ml |
| `PER_QC_RUN` | Sekali per hasil QC yang dicatat | Kontrol hematologi 1 run |

Contoh yang diuji di lingkungan pengembangan dengan simulator alat sungguhan: order DL + GDS, tabung EDTA dan
serum diterima, hasil dikirim Sysmex dan Mindray. Kartu stok mencatat diluent −28 ml, lyse −1 ml, glukosa
−1 tes, tabung EDTA −1, tabung serum −1, masing-masing `PAKAI_PASIEN`. Pesan yang sama dikirim ulang:
tidak ada potongan baru. Run ulang (waktu periksa baru, PLT berubah): diluent −28 ml dan lyse −1 ml sebagai
`PAKAI_RERUN`.

![Kartu stok diluent setelah hasil Sysmex masuk](images/web-inventory-kartu-stok.png)

Batch yang dipakai mengikuti **FEFO**: vial yang sedang terbuka lebih dulu, lalu ED terdekat, lalu tanggal
terima. Stok hanya diambil dari lokasi kerja:

- hasil dari alat mengambil dari lokasi yang ditautkan ke alat itu (Pengaturan → Lokasi → alat);
- hasil manual, tabung, dan QC tanpa alat mengambil dari lokasi bertanda *lokasi kerja*;
- stok gudang tidak pernah terpotong otomatis. Pindahkan dulu ke lokasi kerja lewat tab Pemakaian.

Bila stok di lokasi kerja kurang, yang tersedia dipotong dan sisanya masuk **pemakaian tertunda**. Tertunda
diselesaikan otomatis saat barang itu diterima, atau ditutup saat opname lokasi itu disetujui (selisihnya
sudah tercermin di hitungan fisik).

Gunakan **simulasi** di tab Aturan pemakaian untuk melihat apa yang akan terpotong oleh satu order
sebelum aturan dipakai.

## Kegiatan rutin

| Kapan | Siapa | Kegiatan |
|---|---|---|
| Pagi dan sore | Analis | Isi log suhu tiap lokasi. Di luar rentang: tulis tindakan, cek ulang |
| Saat membuka reagen/kontrol | Analis | Tab Buka vial: scan label batch, tempel label vial yang tercetak |
| Awal shift per alat | Analis | Tab Pemakaian → template harian (start-up, cleaning) |
| Barang datang | Admin logistik | Tab Penerimaan: isi lot, ED, suhu terima, COA, cetak label batch, bukukan |
| Barang karantina | Koordinator | Periksa, lalu lepas karantina atau musnahkan |
| Mingguan | Koordinator | Saran pemesanan → permintaan → ajukan/setujui |
| Akhir bulan | Analis + koordinator | Opname per lokasi, setujui; cetak rekap log suhu untuk akreditasi |
| Saat ada barang kedaluwarsa/rusak | Koordinator | Pemusnahan, cetak berita acara, tanda tangan saksi |

## Penjadwal harian

`lis inventory harian` menandai batch lewat ED dan vial lewat masa stabil sebagai kedaluwarsa, mencatat audit
`INVENTORY_HARIAN`, dan mencetak ringkasan peringatan. Di produksi dijalankan systemd timer setiap hari pukul
00.15:

```bash
sudo cp deploy/systemd/lis-inventory-harian.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lis-inventory-harian.timer
systemctl list-timers lis-inventory-harian.timer
journalctl -u lis-inventory-harian.service -n 20
```

## Laporan

| Laporan | Isi |
|---|---|
| Kartu stok | Mutasi satu barang dalam periode dengan saldo berjalan |
| Stok per lokasi | Sisa per barang per lokasi dengan nilai |
| Mendekati kedaluwarsa | Batch dengan ED dalam periode |
| Pemakaian per kategori per bulan | Jumlah dan nilai dipakai vs terbuang |
| Rasio reagen terpakai vs tes pasien | Membandingkan pemakaian reagen dengan jumlah hasil, untuk mendeteksi pemborosan atau run ulang berlebihan |
| Pemakaian per vendor KSO | Untuk rekonsiliasi tagihan KSO |
| Nilai persediaan | Nilai stok saat ini per kategori (batch tersedia, karantina, dan kedaluwarsa yang belum dimusnahkan) |
| Rekap stok opname | Selisih per opname yang disetujui |

Semua laporan bisa diunduh sebagai Excel (`GET /api/v1/inventory/laporan/<jenis>?format=xlsx`) atau dicetak.

## Keputusan desain

Bagian yang tidak diatur spesifikasi, diputuskan sebagai berikut:

- **Tabel LIS tidak diubah.** Semua data inventory ada di tabel `inv_*` (migrasi `0010_inventory`). Lokasi
  kerja alat disimpan di `inv_lokasi_alat`, bukan kolom baru di `alat`.
- **Kirim ulang vs run ulang.** Setiap hasil dari alat diberi tanda run: waktu pemeriksaan yang dikirim alat,
  atau bila alat tidak mengirim waktu, sidik nilai semua parameter pada spesimen itu. Tanda run yang sudah
  tercatat berarti pesan dikirim ulang dan tidak memotong stok. Tanda run baru pada hasil yang sudah terisi
  dicatat sebagai `PAKAI_RERUN`. Run ulang tanpa waktu dari alat dengan nilai yang persis sama tidak bisa
  dibedakan dari kirim ulang.
- **Run ulang pada hasil yang sudah diverifikasi tetap memotong stok.** Hasilnya tidak ditimpa (hasil terkunci
  hanya bisa dikoreksi lewat alur koreksi), tetapi reagennya sungguh terpakai di alat.
- **Input manual tidak menerapkan `PER_SAMPEL_ALAT`** dan aturan yang terikat ke alat tertentu, karena tidak
  diketahui alat mana yang menjalankan sampel. Aturan `PER_PARAMETER`/`PER_PANEL` tanpa alat tetap berlaku.
  Hasil manual hanya memotong sekali, saat pertama terisi; mengubah angka tidak memotong lagi.
- **Kunci idempoten.** Setiap pemotongan otomatis menulis satu baris `inv_pemakaian_otomatis` dengan kunci unik
  (jenis, aturan, hasil/order item/spesimen/QC, tanda run), disisipkan dengan `ON CONFLICT DO NOTHING`.
  Kunci yang sudah ada berarti peristiwa itu sudah pernah memotong stok.
- **Galat inventory tidak menggagalkan penyimpanan hasil.** Pemotongan otomatis berjalan di savepoint sendiri;
  bila gagal, hanya bagian inventory yang dibatalkan dan galatnya masuk log.
- **Tabung (`PER_SPESIMEN`).** Dipotong sekali per baris `spesimen` saat tabung diterima, atau saat tabung yang
  belum diterima ditolak. Pengambilan ulang membuat baris spesimen baru, jadi ikut memotong.
- **QC.** Setiap baris `qc_hasil` menerapkan aturan `PER_QC_RUN` (material kontrol) dan `PER_PARAMETER`
  (reagen) untuk pemeriksaan dan alat material itu, sebagai `PAKAI_QC`. Untuk kontrol hematologi yang satu
  kali run menghasilkan banyak parameter, pasang `PER_QC_RUN` hanya pada satu parameter wakil (mis. HGB).
  Satu baris QC adalah satu level, jadi satuan pakai material kontrol dihitung per level: set 3 level untuk
  6 kali run diisi 18 "run level". Mencatat QC L1 dan L2 memotong 2.
- **Rantai dingin dan COA.** `inv_barang.suhu_simpan` bernilai `RUANG`, `DINGIN` (2–8 °C), atau `BEKU`.
  Barang `DINGIN`/`BEKU` wajib suhu terima dalam rentang. Kategori dengan `wajib_coa` (reagen, kontrol,
  kalibrator) wajib ada COA. Barang yang gagal cek tidak bisa berstatus DITERIMA: KARANTINA atau DITOLAK.
- **Vial dibuka.** Kedaluwarsa setelah buka = min(ED lot, tanggal buka + stabilitas). Vial yang lewat masa
  stabil ditandai kedaluwarsa oleh penjadwal; sisa isinya dicatat dibuang lewat pemakaian manual.
- **Satuan.** Stok disimpan dalam satuan pakai (ml, tes, pcs). Penerimaan diisi dalam satuan beli dan
  dikalikan isi per kemasan.
- **Peran.** `KOORDINATOR` mewarisi semua akses `ANALIS` (backend `WARISAN` di `lis/core/auth.py`, frontend
  `src/lib/peran.ts`). `LOGISTIK` hanya membuka menu inventory. Mengajukan, menyetujui, dan menolak permintaan
  hanya oleh koordinator: admin logistik menyiapkan draf dan menandai barang dikirim.
- **Opname.** Jumlah sistem difoto saat lembar hitung dibuat. Saat disetujui, selisih dibukukan sebagai
  `PENYESUAIAN`, dan pemakaian tertunda barang di lokasi itu ditutup.
- **Penjadwal dan ekspor.** Mengikuti tumpukan yang sudah ada: systemd timer + perintah CLI (bukan scheduler
  framework), Excel dengan openpyxl, PDF lewat cetak browser.

## Untuk developer

| Bagian | Berkas |
|---|---|
| Migrasi | `backend/migrations/versions/0010_inventory.py` |
| Model | `backend/lis/models/inventory.py` |
| Service | `backend/lis/services/inventory/`: `stok.py` (satu-satunya yang mengubah `inv_batch.qty`, FEFO, `FOR UPDATE`), `otomatis.py` (aturan pemakaian), `operasi.py` (buka vial, pakai, pindah, opname, pemusnahan, kedaluwarsa), `pengadaan.py` (saran, permintaan, penerimaan), `pantau.py` (dashboard, suhu, laporan) |
| Titik sambung ke LIS | `lis/alat/simpan.py` (hasil dari alat), `lis/services/hasil.py`, `lis/services/spesimen.py`, `lis/services/qc.py` |
| API | `backend/lis/api/inventory.py`, prefiks `/api/v1/inventory` |
| Frontend | `frontend/src/views/inventory/`, halaman cetak `frontend/src/views/cetak/` |
| Test | `backend/tests/test_inventory_stok.py`, `backend/tests/test_inventory_alur.py`, langkah 6 di `frontend/e2e/alur-lengkap.spec.ts` |

Test yang wajib tetap hijau: FEFO, idempoten (kirim ulang), `PER_PANEL` tidak berlipat, `PER_SAMPEL_ALAT`
sekali per sampel, run ulang sebagai `PAKAI_RERUN`, stok kurang menjadi tertunda tanpa menahan hasil,
kedaluwarsa setelah buka, opname menjadi `PENYESUAIAN`, dan kartu stok menolak `UPDATE`/`DELETE`.

Data contoh (`lis seed --contoh`) membuat lokasi gudang, kulkas reagen, dan meja kerja, barang hematologi,
kimia, BMHP, kontrol, dan rapid test, beberapa batch dengan ED dekat, serta aturan pemakaian untuk Sysmex,
Mindray, tabung, dan GDS.
