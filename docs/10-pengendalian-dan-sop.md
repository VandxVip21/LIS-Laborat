# 10. Pengendalian internal dan SOP

Dokumen ini untuk kepala laboratorium, admin lab, dan auditor. Isinya: siapa boleh melakukan apa, pengendalian yang dipaksakan oleh aplikasi, prosedur yang tetap harus dijalankan manusia, kebijakan retensi data, dan daftar uji penerimaan sebelum aplikasi dipakai untuk pasien.

Aplikasi menegakkan sebagian besar aturan sendiri, tetapi tidak semuanya. Bagian bertanda **SOP** adalah tanggung jawab petugas dan harus dimasukkan ke dokumen mutu laboratorium.

## Matriks peran dan akses

| Pekerjaan | ADMIN | SAMPLING | ANALIS | DOKTER_PK | KASIR |
|---|:-:|:-:|:-:|:-:|:-:|
| Registrasi pasien dan order | ✓ | ✓ | ✓ | | ✓ |
| Melihat data lengkap pasien (NIK, No. HP tanpa disamarkan) | ✓ | ✓ | ✓ | | ✓ |
| Membatalkan order atau item | ✓ | ✓ | | | |
| Sampling dan cetak label | ✓ | ✓ | ✓ | | |
| Penerimaan dan penolakan sampel | ✓ | | ✓ | | |
| Penyimpanan dan pemusnahan sampel | ✓ | | ✓ | | |
| Melihat hasil | ✓ | | ✓ | ✓ | |
| Mengisi hasil, lapor nilai kritis, verifikasi | | | ✓ | ✓ | |
| Validasi, kembalikan ke analis, koreksi setelah validasi | | | | ✓ | |
| Mencatat koreksi sudah disampaikan | ✓ | | ✓ | ✓ | |
| Input hasil QC | ✓ | | ✓ | ✓ | |
| Mendaftarkan bahan kontrol QC | ✓ | | | | |
| Daftar order dan cetak hasil tervalidasi | ✓ | ✓ | ✓ | ✓ | ✓ |
| Unduh data pasien (permintaan pasien) | ✓ | | | | |
| Master data, pengguna, pengaturan, audit log | ✓ | | | | |

Peran `KOORDINATOR` memiliki semua hak kolom `ANALIS` ditambah persetujuan inventory (permintaan, opname, lepas karantina, pemusnahan). Peran `LOGISTIK` tidak memiliki hak apa pun di tabel ini, hanya menu Inventory. Matriks inventory ada di [dokumen 12](12-inventory.md#peran-dan-akses) dan ikut disetujui bersama matriks ini.

Daftar pasien dan hasil pencarian selalu menyamarkan NIK (`3279********0001`) dan No. HP (`********7890`). Data lengkap hanya muncul saat membuka satu pasien, dan setiap pembukaan dicatat di audit log sebagai `LIHAT_PASIEN`. Membuka hasil satu order dicatat sebagai `LIHAT_HASIL`.

**SOP: persetujuan matriks.** Kepala laboratorium menyetujui matriks ini sebelum aplikasi dipakai, dan setiap kali ada perubahan peran.

| | Nama | Tanda tangan | Tanggal |
|---|---|---|---|
| Disetujui, kepala laboratorium | | | |
| Diperiksa, penanggung jawab mutu | | | |
| Dipasang, admin TI | | | |

## Pengendalian yang ditegakkan aplikasi

| Kode audit | Pengendalian | Cara kerja di aplikasi |
|---|---|---|
| T1 | Pemisahan tugas | Orang yang mengisi hasil tidak bisa memverifikasinya, dan orang yang memverifikasi tidak bisa memvalidasinya (`PEMISAHAN_TUGAS`). Untuk lab kecil yang hanya punya satu petugas di shift tertentu, admin bisa menyalakan "Izinkan tanpa pemisahan tugas"; setiap pelanggaran lalu dicatat `TANPA_PEMISAHAN_TUGAS` dan wajib ditinjau |
| T2 | QC sebelum rilis | Hasil pasien untuk pemeriksaan yang punya bahan kontrol tidak bisa divalidasi bila QC hari ini belum diinput atau ditolak (`QC_BELUM_LULUS`). Aturan Westgard: tolak pada 1-3s, 2-2s, R-4s, 4-1s, 10x; peringatan pada 1-2s. Mengulang QC setelah ditolak wajib menyebut tindakan. Lot kedaluwarsa ditolak |
| T3 | Audit log tidak bisa diubah | Setiap baris audit punya nomor urut dan hash SHA-256 yang merangkai baris sebelumnya. Trigger database menolak UPDATE, DELETE, dan TRUNCATE. User aplikasi `lis_app` juga tidak punya hak itu. Panel integritas di menu **Audit log** dan `lis cek-audit` memeriksa rantainya |
| T4 | Server produksi aman | Server menolak start dengan kunci rahasia atau password database bawaan. HTTPS, backup terenkripsi, dan uji restore bulanan: [dokumen 9](09-deploy-produksi.md) |
| T5 | Akses data pasien | Penyamaran NIK dan No. HP, log akses, dokter hanya melihat hasil |
| T6 | Jejak verifikasi dan validasi | `VERIFIKASI_HASIL`, `VALIDASI_HASIL`, `KEMBALIKAN_HASIL`, `LAPOR_KRITIS` tercatat di audit log beserta nomor lab |
| T7 | Keaslian cetakan | Setiap cetakan memuat kode QR ke halaman publik `/v/<kode>` yang menyatakan dokumen asli dan masih berlaku, atau sudah digantikan revisi. Halaman itu hanya menampilkan nama pasien tersamar |
| T8 | Koreksi diberitahukan | Setiap koreksi setelah validasi membuat pemberitahuan revisi. Spanduk di atas layar dan tab **Revisi** di menu Hasil tetap muncul sampai petugas mencatat kepada siapa dan dengan cara apa koreksi disampaikan |
| T9 | Eskalasi nilai kritis | Nilai kritis yang belum dilaporkan lewat dari batas menit (bawaan 30) naik ke atas daftar kerja dan memunculkan spanduk merah |
| T10 | Akun dan password | Password minimal 10 karakter, berisi huruf dan angka, tidak memuat username, bukan password umum, tidak sama dengan 4 password terakhir, kedaluwarsa tiap 90 hari. Lima kali salah mengunci akun 15 menit; admin bisa membuka kunci. Daftar pengguna menandai akun yang lama tidak dipakai |
| T11 | Nilai tidak masuk akal dan delta check | Nilai di luar batas mustahil harus dikonfirmasi dan dicatat `NILAI_DI_LUAR_BATAS`. Perubahan besar dibanding hasil pasien sebelumnya (delta check) harus ditinjau sebelum verifikasi |
| T12 | Penyimpanan dan pemusnahan sampel | Lokasi simpan, waktu, dan petugas tercatat. Pemusnahan ditolak sebelum order selesai dan sebelum lama simpan (bawaan 7 hari) lewat |
| T13 | Retensi dan hak subjek data | Lihat [Retensi data](#retensi-data) dan [Permintaan data oleh pasien](#permintaan-data-oleh-pasien) |
| T14 | SOP dan UAT | Dokumen ini |
| Alat | Hasil dari alat akurat dan tidak hilang | Pesan alat dicatat mentah sebelum diproses. Nilai dan flag memakai aturan input manual. Hasil meragukan (barcode tak dikenal, tabung lain, nilai mustahil, nilai ganda, sudah terverifikasi) tidak disimpan dan ditandai perlu tindakan sampai diproses ulang atau ditangani (`PROSES_ULANG_PESAN_ALAT`, `SELESAI_PESAN_ALAT`). Spanduk muncul bila layanan alat mati: [dokumen 11](11-interfacing-alat.md) |

## Pengaturan pengendalian

Diubah admin di menu **Pengaturan**, bagian Pengendalian. Setiap perubahan tercatat di audit log.

| Pengaturan | Bawaan | Rentang | Catatan |
|---|---|---|---|
| Izinkan tanpa pemisahan tugas | mati | | Nyalakan hanya dengan persetujuan tertulis kepala lab |
| Wajib QC sebelum validasi | nyala | | Hanya berlaku untuk pemeriksaan yang punya bahan kontrol aktif |
| Batas lapor nilai kritis | 30 menit | 5–240 | |
| Masa berlaku password | 90 hari | 0–365 | 0 = tidak kedaluwarsa |
| Batas akun tidak aktif | 90 hari | 30–365 | Akun yang tidak login selama itu ditandai di daftar pengguna |
| Lama simpan sampel | 7 hari | 1–365 | Sesuaikan per jenis sampel dengan kebijakan lab |

## Prosedur

### Akun petugas

**SOP.**
1. Satu akun untuk satu orang. Akun bersama dilarang, karena audit log mencatat nama akun sebagai pelaku.
2. Akun baru dibuat admin atas permintaan tertulis kepala ruangan. Peran sesuai matriks di atas. Password awal diserahkan langsung, dan aplikasi memaksa penggantian saat masuk pertama.
3. Petugas yang pindah atau berhenti: nonaktifkan akunnya pada hari terakhir kerja. Jangan hapus akun: riwayatnya dibutuhkan untuk audit.
4. Akun terkunci karena salah password: admin membuka kunci (**Buka kunci**) hanya setelah memastikan pemiliknya sendiri yang meminta. Tindakan ini tercatat `BUKA_KUNCI`.

### Tinjauan akses berkala

**SOP, setiap bulan.** Admin lab dan kepala lab membuka menu **Pengguna**, menyalakan saklar **Hanya akun aktif yang tidak dipakai lebih dari N hari**, lalu:
1. Menonaktifkan akun yang pemiliknya sudah tidak bekerja di lab.
2. Memeriksa bahwa peran setiap akun masih sesuai tugasnya.
3. Membuka audit log, menyaring `TANPA_PEMISAHAN_TUGAS`, `NILAI_DI_LUAR_BATAS`, `BUKA_KUNCI`, dan `EKSPOR_PASIEN`, lalu menanyakan alasan setiap kejadian yang tidak wajar.
4. Mencatat hasil tinjauan (tanggal, peninjau, temuan, tindak lanjut) di buku tinjauan akses.

### QC harian

**SOP.**
1. Sebelum memeriksa sampel pasien, jalankan bahan kontrol untuk setiap level di setiap alat, lalu input nilainya di menu **QC harian**.
2. Status **Diterima**: lanjutkan pemeriksaan pasien. **Peringatan (1-2s)**: boleh lanjut, tetapi perhatikan tren di grafik Levey-Jennings.
3. Status **Ditolak**: hentikan rilis hasil pemeriksaan itu. Cari penyebab (reagen, kalibrasi, bahan kontrol rusak), perbaiki, ulangi kontrol, dan tulis tindakannya di kolom Tindakan. Aplikasi menolak pengulangan tanpa tindakan.
4. Hasil pasien yang sudah dikeluarkan sejak QC terakhir yang diterima harus ditinjau ulang oleh dokter Sp.PK bila penyebab penolakan bisa memengaruhi hasil itu.
5. Lot bahan kontrol baru: admin mendaftarkan material baru beserta target mean dan SD dari sisipan pabrik atau hasil 20 kali pemeriksaan lab sendiri.

### Nilai kritis

**SOP.**
1. Hasil bertanda `LL` atau `HH` dilaporkan secepatnya ke dokter atau perawat yang merawat, paling lambat sesuai batas menit di Pengaturan.
2. Minta penerima membacakan ulang nama pasien, pemeriksaan, dan nilainya, lalu catat di **Lapor nilai kritis**.
3. Bila penerima tidak bisa dihubungi, naikkan ke dokter jaga atau kepala ruangan. Catat siapa yang akhirnya menerima.
4. Spanduk merah "Kritis belum dilapor" berarti batas sudah terlewat: kepala shift wajib menindaklanjuti saat itu juga.

### Koreksi hasil setelah validasi

**SOP.**
1. Hanya dokter Sp.PK yang mengoreksi, dengan alasan yang jelas (misalnya sampel tertukar, salah ketik). Nilai lama tersimpan di riwayat.
2. Segera beri tahu dokter pengirim atau ruangan bahwa hasil sudah direvisi, lalu buka tab **Revisi** di menu Hasil dan tekan **Catat tersampaikan** (kepada siapa, caranya).
3. Cetakan lama otomatis dinyatakan **sudah direvisi** di halaman verifikasi QR. Bila cetakan lama sudah di tangan pasien, minta dikembalikan dan berikan cetakan baru.
4. Koreksi dilakukan satu orang (dokter Sp.PK), tidak butuh persetujuan kedua. Kepala lab meninjau semua koreksi bulan itu saat tinjauan bulanan (filter audit `KOREKSI_HASIL`).

### Pesan dari alat

**SOP.**
1. Di awal setiap shift, analis penanggung jawab membuka menu **Alat lab**: semua alat aktif berstatus **Tersambung** atau **Menunggu alat**. Bila **Layanan tidak berjalan** atau **Gagal dijalankan**, hubungi TI dan isi hasil manual sampai pulih.
2. Spanduk kuning "pesan dari alat perlu ditindaklanjuti" diselesaikan dalam shift yang sama. Buka **Perlu tindakan**, baca alasannya, lalu bereskan sumbernya (daftarkan order, perbaiki label, lengkapi mapping, ulang pemeriksaan) dan tekan **Proses ulang**.
3. Bila tidak ada hasil yang perlu disimpan (sampel QC, sampel yang sudah diulang dan masuk), tekan **Tandai sudah ditangani** dengan catatan yang jelas.
4. Jangan mengetik ulang hasil dari layar/cetakan alat bila pesannya bisa diproses ulang; proses ulang menjaga sumber hasil tetap tercatat dari alat.
5. Mengubah mapping atau faktor hanya oleh admin, dan setiap perubahan diuji ulang dengan satu sampel ([dokumen 11](11-interfacing-alat.md#uji-sebelum-dipakai)).

### Penyimpanan dan pemusnahan sampel

**SOP.**
1. Setelah pemeriksaan selesai, scan tabung di menu **Penyimpanan** dengan lokasi simpan (misalnya "Kulkas 2 / Rak B").
2. Untuk pemeriksaan ulang atau tambahan, cari tabung lewat lokasi yang tercatat.
3. Setiap minggu, nyalakan saklar **Hanya yang sudah boleh dimusnahkan** di menu Penyimpanan, ambil tabungnya, scan untuk memusnahkan, lalu buang sebagai limbah infeksius sesuai prosedur K3 rumah sakit.

### Permintaan data oleh pasien

Pasien berhak mendapat salinan data pribadinya (UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi).

**SOP.**
1. Pasien atau kuasanya mengajukan permintaan tertulis dan menunjukkan identitas. Petugas memeriksa kecocokan identitas dengan data pasien.
2. Admin membuka order pasien, menekan **Unduh data pasien**, dan menyerahkan berkas JSON atau hasil cetaknya. Pengunduhan tercatat `EKSPOR_PASIEN`.
3. Permintaan **penghapusan** data tidak bisa dipenuhi selama masa retensi rekam medis berjalan (lihat di bawah). Jelaskan alasannya kepada pasien secara tertulis.
4. Permintaan **perbaikan** data identitas (salah nama, tanggal lahir) dilakukan lewat ubah data pasien; perubahan tercatat di audit log. Hasil pemeriksaan tidak diubah lewat jalur ini, melainkan lewat koreksi oleh dokter Sp.PK.
5. Simpan surat permintaan dan bukti penyerahan.

### Bila rantai audit dinyatakan rusak

Panel integritas atau `lis cek-audit` menyatakan **rusak mulai urutan N** berarti ada baris audit yang diubah atau dihapus di luar aplikasi.

**SOP.**
1. Jangan memperbaiki atau menghapus apa pun di database.
2. Laporkan segera ke kepala lab dan TI. Catat waktu penemuan dan nomor urut yang rusak.
3. TI menyalin database apa adanya (`pg_dump`) sebagai barang bukti, lalu membandingkan baris di sekitar urutan N dengan backup terakhir yang rantainya utuh (hash terakhir tercatat di `backup.log`).
4. Periksa siapa yang punya akses superuser atau pemilik database pada rentang waktu itu (log PostgreSQL, log login server).
5. Kepala lab memutuskan tindak lanjut dan mencatatnya. Bila ada dugaan data pasien diubah, tangani sebagai insiden keamanan informasi rumah sakit.

## Retensi data

| Data | Lama simpan | Dasar dan catatan |
|---|---|---|
| Data pasien, order, dan hasil | Minimal 25 tahun sejak kunjungan terakhir pasien | Permenkes No. 24 Tahun 2022 tentang Rekam Medis. Hasil laboratorium adalah bagian rekam medis elektronik. Aplikasi tidak menghapus data ini |
| Riwayat perubahan hasil, laporan nilai kritis, pemberitahuan revisi | Sama dengan hasil | Bagian dari jejak rekam medis |
| Audit log | Sama dengan hasil | Dibutuhkan untuk membuktikan siapa mengubah apa. Tidak bisa dihapus dari aplikasi |
| Hasil QC | Minimal 2 tahun, atau sesuai ketentuan akreditasi lab | Bukti mutu untuk audit akreditasi |
| Backup harian | 14 hari | `LIS_BACKUP_HARI` di `backup.env` |
| Backup tanggal 1 tiap bulan | Disimpan terus | Tinjau tiap tahun; arsip lama tetap terenkripsi |
| Sampel fisik | Sesuai pengaturan lama simpan (bawaan 7 hari) | Atur per kebijakan lab; sampel untuk kasus medikolegal disimpan terpisah dan tidak dimusnahkan lewat aplikasi |

**SOP.** Kepala lab meninjau tabel ini setiap tahun bersama unit rekam medis rumah sakit.

## Daftar uji penerimaan (UAT)

Jalankan di server produksi dengan data uji (pasien fiktif) sebelum dipakai untuk pasien sungguhan, lalu hapus database dan pasang ulang dari awal. Setiap baris diisi oleh penguji dan diparaf kepala lab.

| No | Temuan | Langkah uji | Hasil yang diharapkan | Lulus | Paraf |
|---|---|---|---|:-:|---|
| 1 | T1 | Analis A mengisi hasil, lalu mencoba memverifikasi sendiri | Ditolak: "harus dilakukan orang lain" | | |
| 2 | T1 | Dokter Sp.PK X memverifikasi hasil isian analis A, lalu X mencoba memvalidasinya | Verifikasi berhasil; validasi oleh X ditolak, harus dokter lain | | |
| 3 | T2 | Dokter memvalidasi HGB sebelum QC hari ini diinput | Ditolak: "QC hari ini belum diinput" | | |
| 4 | T2 | Input QC dengan nilai di luar 3 SD, lalu ulangi tanpa tindakan | Status Ditolak; pengulangan tanpa tindakan ditolak | | |
| 5 | T3 | Buka menu Audit log | Panel integritas "Rantai hash utuh" | | |
| 6 | T3 | Sebagai `lis_app` di psql: `DELETE FROM audit_log WHERE urutan=1` | `permission denied` | | |
| 7 | T4 | Start server dengan `SECRET_KEY` pendek dan `COOKIE_SECURE=true` | Server menolak start | | |
| 8 | T4 | Jalankan `lis-backup.service`, lalu `lis-uji-restore.service` | `backup.log` berisi OK; `uji-restore.log` berisi LULUS | | |
| 9 | T4 | Buka `http://` alamat LIS | Dialihkan ke `https://` | | |
| 10 | T5 | Login dokter Sp.PK, coba buka data pasien | Ditolak; hasil tetap bisa dibuka | | |
| 11 | T5 | Admin membuka satu pasien, lalu cek audit log | Ada `LIHAT_PASIEN` atas nama admin | | |
| 12 | T6 | Setelah verifikasi dan validasi, saring audit log per nomor lab | Ada `VERIFIKASI_HASIL` dan `VALIDASI_HASIL` | | |
| 13 | T7 | Cetak hasil, pindai QR dengan ponsel di jaringan RS | Halaman "Asli dan masih berlaku" dengan nama tersamar | | |
| 14 | T8 | Dokter mengoreksi satu hasil | Spanduk revisi muncul; QR cetakan lama menyatakan "sudah direvisi"; spanduk hilang setelah "Catat tersampaikan" | | |
| 15 | T9 | Isi hasil kritis, tunggu melewati batas menit tanpa melapor | Order naik ke atas daftar dengan tanda terlambat; spanduk merah muncul | | |
| 16 | T10 | Ganti password dengan `password123` | Ditolak sebagai password lemah | | |
| 17 | T10 | Login admin pertama kali | Diminta ganti password sebelum bisa membuka menu lain | | |
| 18 | T10 | Salah password 5 kali, lalu admin membuka kunci | Akun terkunci; bisa login lagi setelah dibuka | | |
| 19 | T11 | Isi HGB 45 | Diminta konfirmasi nilai di luar batas mustahil | | |
| 20 | T11 | Pasien dengan HGB lama 14, isi HGB baru 8, lalu verifikasi | Diminta meninjau delta check sebelum verifikasi | | |
| 21 | T12 | Coba musnahkan tabung dari order yang belum selesai | Ditolak | | |
| 22 | T13 | Admin menekan Unduh data pasien | Berkas JSON berisi data lengkap; audit `EKSPOR_PASIEN` | | |
| 23 | Umum | Alur penuh registrasi → sampling → terima → isi → verifikasi → QC → validasi → cetak | Berhasil tanpa galat | | |
| 24 | Alat | Jalankan sampel pasien di setiap alat yang tersambung, bandingkan dengan cetakan alat | Nilai, desimal, satuan, dan flag sama; status Draf, sumber alat | | |
| 25 | Alat | Masukkan tabung dengan barcode yang tidak terdaftar ke alat | Muncul di **Alat lab → Perlu tindakan**; spanduk kuning | | |
| 26 | Alat | Hentikan layanan `lis-alat` | Dalam satu menit spanduk merah "Layanan alat tidak berjalan" | | |
| 27 | Alat | Sysmex dua arah: scan tabung berorder darah lengkap | Alat menerima daftar tes HGB, WBC, HCT, PLT (sesuai mapping) | | |

Uji otomatis yang sama (kecuali nomor 6–9 dan 24–27 yang butuh server dan alat sungguhan) dijalankan oleh `uv run pytest` dan `npx playwright test`; lihat [dokumen 8](08-aplikasi-web.md#pengujian).

## Di luar cakupan versi ini

- **Tanda tangan elektronik tersertifikasi (BSrE/PSrE).** Validasi saat ini adalah tanda tangan elektronik tidak tersertifikasi (akun pribadi + audit log + QR). Integrasi TTE tersertifikasi direncanakan bersama SATUSEHAT.
- **Entri ganda** untuk hasil yang diketik manual tidak diwajibkan. Pengendaliannya adalah verifikasi oleh orang kedua.
- **Enkripsi per kolom** untuk NIK dan No. HP tidak dipakai. Perlindungannya enkripsi disk, hak akses, penyamaran, dan log akses.
- **Log baca** hanya untuk membuka detail pasien dan hasil satu order, tidak untuk setiap daftar.
