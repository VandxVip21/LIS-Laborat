# 11. Menyambungkan alat lab (interfacing)

Dokumen ini untuk teknisi/TI yang menyambungkan analyzer ke LIS, dan admin lab yang mengatur mapping dan menindaklanjuti pesan dari alat. Layanannya adalah bagian dari aplikasi web (dokumen 8) dan menulis langsung ke database PostgreSQL yang sama. Service Node.js di dokumen 1–6 adalah versi lama yang menulis ke MySQL; untuk aplikasi web, pakai layanan di dokumen ini.

## Cara kerja

```
Analyzer ──LAN / RS-232 / folder──▶ layanan lis-alat ──▶ PostgreSQL ──▶ menu Hasil (status Draf)
             ASTM E1381/E1394            │                                     │
             HL7 v2 (MLLP)               └─ log pesan mentah ──▶ menu Alat lab  └─ verifikasi analis
```

1. Alat mengirim hasil. Layanan menjawab di tingkat protokol (ACK per frame ASTM, ACK HL7 setelah hasil tersimpan) sehingga alat mengirim ulang bila ada gangguan.
2. Pesan **dicatat mentah dulu**, sebelum diproses. Pesan tidak pernah hilang meski mapping belum lengkap atau database sesaat sibuk, dan bisa diproses ulang dari menu **Alat lab**.
3. Barcode dicocokkan ke tabung (`2612130001-01`), atau ke nomor lab/nomor order bila alat hanya mengirim itu.
4. Kode parameter alat dicocokkan lewat mapping, dikali faktor bila satuan berbeda, lalu disimpan dengan **aturan yang sama persis dengan input manual**: format desimal per pemeriksaan, flag dari nilai rujukan LIS menurut jenis kelamin dan umur, nilai kritis, pemeriksaan hitungan (rumus) terisi ulang.
5. Hasil masuk berstatus **Draf**, penginput "Interface alat (sistem)". Analis memverifikasi seperti biasa; mengubah hasil dari alat wajib disertai alasan.
6. Host query (dua arah): saat alat membaca barcode dan bertanya "tes apa untuk sampel ini?", LIS membalas daftar tes yang dipesan dan belum diverifikasi.

![Menu Alat lab: status sambungan dan rincian pesan](images/web-alat.png)

## Alat yang sudah punya profil

Profil berisi format pesan, kekhasan alat, dan mapping kode yang lazim. Lihat daftarnya dengan `lis alat profil`.

| Profil | Alat | Protokol | Sambungan lazim | Dua arah |
|---|---|---|---|---|
| `sysmex-xn` | Sysmex XN-L / XN (XN-330, 350, 450, 550, 1000) | ASTM | LAN, alat menyambung ke LIS | Ya |
| `sysmex-xp` | Sysmex XP-100 / XP-300 | ASTM | RS-232, 9600 baud | Tidak |
| `mindray-bc` | Mindray BC (BC-20s, 30s, 5000, 5150, 5380, 6000) | HL7 | LAN, alat menyambung ke LIS | Tidak |
| `mindray-bs` | Mindray BS (BS-120, 200, 230, 240, 380, 430, 480, 800) | HL7 | LAN, alat menyambung ke LIS | Tidak |
| `erba-xl` | Erba XL-200 / XL-640 / XL-1000 | ASTM | RS-232 atau LAN | Tidak |
| `snibe-maglumi` | Snibe Maglumi (800, 2000, X3, X8) | ASTM | LAN | Tidak |
| `astm-umum` | Alat ASTM lain (cobas c111, DiaSys, Dirui, ...) | ASTM | sesuai alat | Tidak |
| `hl7-umum` | Alat HL7 v2 lain | HL7 | sesuai alat | Tidak |

Profil adalah titik awal, bukan jaminan. Kode tes kimia dan imunologi mengikuti nama tes yang diatur di alat masing-masing, dan format bisa berbeda antar versi firmware. Setiap alat **wajib diuji dengan sampel sungguhan** sebelum dipakai untuk pasien (lihat [Uji sebelum dipakai](#uji-sebelum-dipakai)). Dua arah baru diaktifkan untuk format Sysmex XN; untuk alat lain, nyalakan saklar **Dua arah** hanya setelah balasan query terbukti diterima alat.

## Menyambungkan alat baru

1. **Master data → Alat → Tambah.** Pilih **Profil alat**, lalu isi:

   | Koneksi | Kapan dipakai | Host | Port |
   |---|---|---|---|
   | `TCP_SERVER` | Alat yang menyambung ke LIS (paling umum: Sysmex XN, Mindray) | kosong | port yang didengar LIS, mis. `5100`. Satu port per alat |
   | `TCP_CLIENT` | Alat yang menunggu disambung (alat sebagai server) | IP alat | port alat |
   | `SERIAL` | Kabel RS-232 / USB-serial | kosong | `/dev/ttyUSB0@9600` (Linux) atau `COM3@9600` (Windows) |
   | `FOLDER` | Alat yang menaruh file hasil di folder bersama | path folder | kosong |

   Untuk serial di Linux, lebih aman memakai nama tetap `/dev/serial/by-id/usb-...@9600` daripada `/dev/ttyUSB0` yang bisa berganti setelah reboot. Folder hasil diproses lalu dipindah ke subfolder `terproses` (atau `gagal`).

2. **Mapping kode.** Buka alat tersebut → **Isi dari profil alat**. LIS mencocokkan kode lazim profil dengan kode pemeriksaan di master. Periksa barisnya, lengkapi kode yang tidak tercocokkan, lalu **Simpan mapping**. Isi **Faktor** bila satuan alat berbeda dari satuan LIS (alat mengirim g/L, LIS memakai g/dL: faktor `0.1`). Parameter yang dikirim alat tetapi tidak dilaporkan lab boleh dibiarkan tanpa mapping; LIS melewatinya tanpa peringatan.

3. **Setelan di alat.** Isi IP server LIS dan port yang sama (TCP_SERVER), atau baud rate yang sama (serial). Catatan setelan per profil tampil di menu **Alat lab**.

4. **Cek sambungan.** Dalam 15 detik setelah disimpan, layanan memuat setelan baru tanpa perlu di-restart. Kartu alat di menu **Alat lab** menunjukkan **Menunggu alat** (LIS siap) lalu **Tersambung** saat alat menyambung.

## Aturan akurasi: kapan hasil tidak disimpan

Hasil yang meragukan tidak ditulis ke tabel hasil. Pesannya ditandai **perlu tindakan**, muncul di menu **Alat lab**, dan spanduk kuning tampil di semua halaman lab.

| Keadaan | Yang terjadi | Tindakan petugas |
|---|---|---|
| Barcode tidak cocok dengan order mana pun | Tidak disimpan | Periksa label. Bila order belum didaftarkan, daftarkan lalu **Proses ulang** |
| Order sudah dibatalkan / tabung sudah ditolak | Tidak disimpan | Pastikan sampel yang benar; biasanya cukup **Tandai sudah ditangani** |
| Barcode tabung lain (mis. tabung serum dibaca alat hematologi) | Parameter tabung lain tidak diisi | Periksa tabung yang dimasukkan ke alat |
| Nilai di luar batas mustahil (mis. HGB 250) | Tidak disimpan | Periksa sampel (bekuan, volume). Bila memang benar, isi manual dengan konfirmasi |
| Nilai bukan angka untuk pemeriksaan angka (`----`, `***`) | Tidak disimpan | Ulang pemeriksaan atau isi manual |
| Dua nilai berbeda untuk satu parameter dalam satu pesan | Tidak disimpan | Ulang pemeriksaan |
| Alat menandai hasil tidak bisa diperiksa/salah | Tidak disimpan | Ulang pemeriksaan |
| Hasil sudah diverifikasi, alat mengirim nilai berbeda | Tidak ditimpa | Bila nilai baru yang benar, kembalikan hasil atau pakai koreksi hasil |
| Tidak ada satu pun parameter tersimpan karena mapping kosong | Tidak disimpan | Lengkapi mapping lalu **Proses ulang** |

Yang tidak dianggap masalah dan tidak memunculkan peringatan: parameter yang tidak dipesan di order itu (alat hematologi selalu mengirim paket lengkap), kode yang tidak dipetakan selama parameter lain tersimpan, baris non-hasil seperti mode sampel dan histogram, dan hasil ulang yang nilainya sama.

Hasil yang dikirim ulang dengan nilai berbeda sebelum diverifikasi menggantikan nilai lama, dan perubahan itu tercatat di **Riwayat** hasil dengan alasan "Hasil ulang dari alat ...".

## Menindaklanjuti pesan

![Pesan perlu tindakan: barcode tidak dikenal](images/web-alat-tindakan.png)

Buka **Alat lab → Perlu tindakan**, klik pesannya. Rincian menunjukkan barcode, order yang cocok, parameter yang tersimpan, yang dilewati beserta alasannya, dan pesan mentah dari alat.

- **Proses ulang**: setelah masalahnya dibereskan (order didaftarkan, mapping dilengkapi). Hasil tetap tercatat berasal dari alat; siapa yang menekan tombol tercatat di audit log (`PROSES_ULANG_PESAN_ALAT`).
- **Tandai sudah ditangani**: bila tidak ada yang perlu disimpan (mis. sampel QC, sampel yang sudah diulang). Catatan wajib diisi dan tercatat di audit log (`SELESAI_PESAN_ALAT`).

SOP lengkapnya ada di [dokumen 10](10-pengendalian-dan-sop.md#pesan-dari-alat).

## Menjalankan layanan

Produksi (systemd, lihat [dokumen 9](09-deploy-produksi.md#6-menjalankan-api-dan-layanan-alat-dengan-systemd)):

```bash
sudo cp /opt/lis/deploy/systemd/lis-alat.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now lis-alat
journalctl -u lis-alat -f
```

Pengembangan:

```bash
cd backend
uv run lis alat jalankan                  # semua alat aktif
uv run lis alat jalankan --alat 1,3       # hanya alat tertentu
```

Bila layanan mati, kartu alat menampilkan **Layanan tidak berjalan** dan spanduk merah muncul di semua halaman lab dalam satu menit.

Firewall: buka port alat (5100, 5200, ...) **hanya untuk IP alat**, mis. `sudo ufw allow from 192.168.10.21 to any port 5100 proto tcp`. Port serial butuh user `lis` di grup `dialout` (sudah diatur unit systemd). Folder hasil harus bisa dibaca-tulis user `lis` dan ditambahkan ke `ReadWritePaths` di unit.

## Uji tanpa alat (simulator)

Simulator mengirim pesan contoh persis seperti alat sungguhan, lewat jalur jaringan yang sama:

```bash
uv run lis alat simulasi --profil sysmex-xn  --port 5100 --barcode 2612130001-01 --query
uv run lis alat simulasi --profil mindray-bs --port 5200 --barcode 2612130001-02
uv run lis alat simulasi --profil astm-umum  --port 5500 --barcode 2612130001-02 --file pesan-dari-alat.txt
```

`--query` mengirim host query dulu dan mencetak balasan LIS. `--file` mengirim isi file (mis. pesan yang disalin dari menu Alat lab) untuk mengulang kasus nyata.

## Uji sebelum dipakai

Lakukan untuk setiap alat, catat di formulir validasi alat, tanda tangan penanggung jawab lab:

1. Kartu alat **Tersambung**.
2. Jalankan minimal 5 sampel pasien dengan nilai yang mencakup rendah, normal, tinggi, dan kritis. Bandingkan setiap parameter di LIS dengan cetakan alat: nilai, desimal, satuan, flag.
3. Untuk parameter dengan faktor, hitung ulang satu nilai dengan tangan.
4. Kirim ulang satu sampel: nilai yang sama tidak membuat riwayat; nilai berbeda tercatat di Riwayat.
5. Masukkan satu barcode yang tidak terdaftar: muncul di **Perlu tindakan**.
6. Dua arah (bila dipakai): alat menerima daftar tes yang benar untuk sampel dengan dan tanpa order.
7. Putuskan kabel/jaringan sebentar: kartu berubah status, lalu tersambung lagi dan hasil berikutnya masuk.

## Batasan versi ini

- Host query HL7 (`QRY^Q02` Mindray) belum didukung. Alat HL7 tetap mengirim hasil; daftar tes di alat diisi manual atau lewat barcode.
- Satu port TCP_SERVER untuk satu alat. Dua alat yang sama butuh dua baris alat dengan port berbeda.
- QC yang dikirim alat tidak dibaca otomatis ke menu QC harian; pesannya muncul sebagai barcode tidak dikenal dan bisa ditandai ditangani.
- Gambar histogram/scattergram tidak disimpan.

## Masalah umum

| Gejala | Penyebab yang paling sering |
|---|---|
| Kartu tetap **Menunggu alat** | IP/port di alat salah, firewall menutup port, kabel LAN |
| **Gagal dijalankan**: port tidak bisa dipakai | Port sudah dipakai program lain (mis. service Node lama). Matikan program itu atau ganti port |
| Serial **Gagal dijalankan** | Nama port salah, user `lis` bukan anggota `dialout`, kabel null-modem tertukar |
| Pesan masuk tapi "kode alat belum dipetakan" untuk semua parameter | Mapping belum diisi atau kode di alat berbeda dari profil. Lihat kode di pesan mentah, samakan di mapping |
| Barcode tidak dikenal padahal order ada | Alat memotong/menambah nol di barcode, atau label dicetak ulang. Bandingkan nomor di rincian dengan barcode tabung |
| Alat mengulang kirim terus | Database tidak bisa diakses (HL7 mendapat ACK `AE`). Cek `journalctl -u lis-alat` |
