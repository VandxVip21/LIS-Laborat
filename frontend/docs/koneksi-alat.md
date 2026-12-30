# Koneksi alat (pop-up "Menghubungkan")

Bagian **Koneksi alat** di halaman **Alat lab** menampilkan daftar analyzer beserta status sambungannya. ADMIN bisa
menambah atau mengubah alat langsung di halaman ini. Setiap kali alat disimpan, LIS langsung menguji sambungannya
di pop-up "Menghubungkan": tiga langkah terlihat berjalan, lalu hasilnya ditampilkan (berhasil, siap menerima, atau
gagal dengan petunjuk yang bisa diikuti petugas lab).

> **Status: hanya berjalan di mode mock.** Tes koneksi baru berfungsi sungguhan setelah backend menyediakan endpoint
> `connection-tests` dan antrean tes di layanan interfacing (lihat [Ketergantungan ke backend](#ketergantungan-ke-backend)).
> Sampai saat itu flag `VITE_FITUR_KONEKSI_ALAT` mati di build biasa, dan halaman Alat lab tampil persis seperti
> sebelumnya.

Kode: `src/features/koneksi-alat/`, adapter dan tipe API `src/api/instruments.ts`, mock `src/mocks/instruments.ts`.

## Siapa boleh melakukan apa

| Tindakan | ADMIN | ANALIS | DOKTER_PK |
|---|---|---|---|
| Melihat daftar alat dan statusnya | ya | ya | ya |
| Tambah alat, Ubah alat | ya | tidak | tidak |
| Hubungkan / Uji koneksi dari daftar | ya | ya | tidak |
| "Ubah pengaturan" di pop-up saat gagal | ya | tidak (Coba lagi tetap ada) | tidak |
| Batalkan tes yang sedang berjalan | ya | ya | tidak |

KOORDINATOR mewarisi hak ANALIS. Pembagian ini sama dengan backend: `POST/PUT /master/alat` hanya ADMIN, endpoint
tes koneksi untuk ADMIN dan ANALIS, DOKTER_PK hanya membaca (`src/features/koneksi-alat/flag.ts`). DOKTER_PK tidak
melihat kolom Aksi sama sekali.

Aktif/nonaktif alat, pemetaan kode tes, dan alat jenis FOLDER tetap diatur di **Master data**. Alat FOLDER dan alat
nonaktif tampil di daftar tanpa tombol Hubungkan; di tempatnya ada keterangan "Alat folder" atau "Alat nonaktif",
ditambah tautan "atur di Master data" untuk ADMIN.

## Alur

```mermaid
flowchart TD
  A[Daftar alat] -->|ADMIN: Tambah alat / Ubah| F[Form alat]
  F -->|Simpan, valid| S[(POST/PUT /master/alat)]
  S --> P[Pop-up Menghubungkan]
  A -->|ADMIN/ANALIS: Hubungkan atau Uji koneksi| P
  P --> L1[1. Menyambungkan / membuka port]
  L1 --> L2[2. Tersambung]
  L2 --> L3[3. Menyimpan pengaturan]
  L3 --> OK[Berhasil terkoneksi]
  L1 -->|LIS sebagai server, alat belum menyambung| SIAP[Siap menerima data]
  L1 -->|galat| G[Gagal + daftar periksa]
  P -->|Batalkan / X / Escape| B[Tes dibatalkan]
  G -->|Ubah pengaturan, ADMIN| F
  G -->|Coba lagi| P
  OK -->|Selesai| A2[Daftar: baris disorot 'Baru terhubung']
```

### Tambah atau ubah alat, lalu Simpan

1. ADMIN menekan **Tambah alat** (atau **Ubah** di baris alat). Form berisi nama alat, jenis pemeriksaan
   (kategori), merk dan model, profil alat (opsional), jenis koneksi, protokol (ASTM E1381/E1394 atau HL7 v2.x), dan
   arah data (dua arah atau satu arah).
2. Jenis koneksi menentukan isian berikutnya:
   - **TCP/IP, LIS sebagai server**: alat yang menghubungi LIS. Isi port di server LIS dan (dianjurkan) IP yang
     diizinkan.
   - **TCP/IP, LIS sebagai client**: LIS yang menghubungi alat. Isi IP alat dan port.
   - **Serial RS-232**: kabel serial atau USB-serial. Isi port serial, baud, dan data/paritas/stop.
3. Isian diperiksa saat Simpan: wajib isi, IPv4 empat bagian 0–255 tanpa nol di depan, port 1–65535
   (`src/lib/jaringan.ts`). Galat dari server (422/409) tampil di form.
4. Setelah tersimpan, form tertutup dan **pop-up "Menghubungkan" langsung terbuka**. Alat tetap tersimpan apa pun
   hasil tesnya, juga bila tes dibatalkan ([screenshot 10](screenshots/koneksi-alat/10-tersimpan.png)).
5. Saat pop-up ditutup, fokus kembali ke tombol yang membuka form ("Tambah alat" atau "Ubah").

### Hubungkan atau Uji koneksi dari daftar

Di baris alat berstatus **Terputus** tombolnya **Hubungkan** (biru, menonjol). Di status lain tombolnya **Uji
koneksi**. Keduanya membuka pop-up yang sama untuk pengaturan alat yang tersimpan sekarang. Saat pop-up ditutup,
fokus kembali ke tombol di baris itu.

### Isi pop-up

- Ilustrasi analyzer ↔ server LIS dengan jenis sambungan (TCP/IP atau Serial) dan alamatnya. Selama tes berjalan
  titik bergerak di jalurnya; dengan `prefers-reduced-motion` semua gerak berhenti, langkah tetap berganti.
- Tiga langkah. Teks langkah 1 mengikuti jenis koneksi: "Menyambungkan koneksi ke IP:port" (client), "Menunggu alat
  menyambung ke port N" (server), "Membuka port /dev/ttyUSB0 (9600)" (serial). Langkah 2 "Tersambung" (dengan waktu
  respons dalam ms), langkah 3 "Menyimpan pengaturan".
- Log tes terbuka selama tes berjalan; setelah selesai ada di balik tombol **Lihat log**.
- Hasil akhir diberi fokus supaya langsung dibaca pembaca layar. Perubahan langkah diumumkan lewat `aria-live`.
- Setelah **Selesai** pada hasil berhasil: baris alat disorot hijau dengan penanda teks **Baru terhubung** selama
  sekitar 5 detik, toast "<nama> terhubung." tampil, dan kalimat yang sama diumumkan lewat `aria-live="polite"`.

## Status di daftar alat

Daftar memakai `GET /alat/status` (satu query bersama banner layanan dan saringan pesan, dimuat ulang tiap 15
detik). Status dari backend dipetakan ke empat status, selalu sebagai ikon + teks
(`statusDari` di `src/api/instruments.ts`):

| Di layar | Kondisi di backend | Keterangan kecil di bawahnya |
|---|---|---|
| **Terhubung** (hijau) | alat aktif, layanan hidup, `status_koneksi = TERHUBUNG` | – |
| **Menunggu alat** (biru) | `status_koneksi = MENUNGGU` | – |
| **Terputus** (merah) | `TERPUTUS` atau `GALAT`; juga status lain yang tidak dikenal | `status_ket` (mis. "Gagal menyambung ke 192.168.10.41:5200: timeout; dicoba lagi"); tanpa keterangan: "Konektor belum berjalan" |
| **Terputus** (merah) | layanan interfacing mati (`layanan_hidup = false`) | "Layanan interfacing tidak berjalan", ditambah banner merah di atas halaman |
| **Nonaktif** (abu-abu) | `aktif = false` | – |

**"Menunggu alat"** khusus mode *LIS sebagai server*: LIS sudah membuka port dan siap, tetapi alat belum
menyambung. Ini bukan galat. Banyak analyzer baru menyambung saat ada hasil yang dikirim, jadi status ini bisa
bertahan sampai sampel pertama dijalankan.

## Tahap tes koneksi

Satu tes = satu baris di antrean tes backend. Frontend membuat tes (`POST`), lalu membaca keadaannya tiap 1 detik
(`GET`, tanpa tumpang tindih) sampai tahap akhir. Batas waktunya dari backend (`timeout_seconds`), bukan dari
frontend.

```mermaid
stateDiagram-v2
  [*] --> connecting
  connecting --> connected
  connected --> saving
  saving --> done
  connecting --> ready: hanya LIS sebagai server
  connecting --> failed
  connected --> failed
  saving --> failed
  connecting --> cancelled: DELETE
  connected --> cancelled: DELETE
  saving --> cancelled: DELETE
  done --> [*]
  ready --> [*]
  failed --> [*]
  cancelled --> [*]
```

| Tahap | Arti | Di pop-up |
|---|---|---|
| `connecting` | Layanan mulai: menyambung ke alat (client), membuka port dan menunggu alat (server), atau membuka port serial. | Langkah 1 berjalan |
| `connected` | Alat menjawab; `latency_ms` dan `connected_at` terisi. | Langkah 1–2 selesai |
| `saving` | Konektor permanen dijalankan dengan setelan baru. | Langkah 3 berjalan |
| `done` | Berhasil. | **Berhasil terkoneksi** (hijau) dengan alamat, protokol, waktu respons, jam tersambung |
| `ready` | Hanya *LIS sebagai server*: port terbuka dan setelan tersimpan, tetapi alat belum menyambung dalam batas waktu. | **Siap menerima data** (kuning) |
| `failed` | Gagal; `error_code` dan `error_message` terisi. | Judul galat, penjelasan, daftar periksa, Detail teknis (merah, `role="alertdialog"`) |
| `cancelled` | Dibatalkan lewat `DELETE`. | **Tes dibatalkan** |

**"Siap menerima data" bukan kegagalan.** Langkah 1 dan 3 selesai, langkah 2 tetap "Menunggu". Petunjuk di pop-up:
jalankan satu sampel atau QC di alat (atau kirim ulang hasil terakhir dari menu alat); status di daftar berubah
menjadi Terhubung begitu alat menyambung.

## Kode galat

Saat tes gagal, pop-up menampilkan tiga lapis informasi (`panduanGalat` di `popupKoneksi.ts`):

1. **Penjelasan untuk petugas lab** dalam bahasa sederhana, ditulis frontend per kode.
2. **Periksa hal berikut**: langkah yang bisa langsung dicek.
3. **Detail teknis**: `error_message` dari backend apa adanya, kecil di paling bawah, untuk admin/IT.

Tujuh kode galat dari tes koneksi:

| Kode | Judul | Penjelasan untuk petugas | Periksa hal berikut |
|---|---|---|---|
| `timeout` | Gagal terhubung: alat tidak merespons | Alat tidak menjawab. Biasanya alat sedang mati, kabelnya lepas, atau pengaturan di alat belum sama dengan di LIS. | TCP: alat menyala dan fitur komunikasi host/LIS aktif; kabel LAN terpasang dan lampu port jaringan menyala; IP dan port di menu alat sama dengan isian; protokol sama (ASTM atau HL7). Serial: alat menyala dan fitur host/LIS aktif; kabel serial terpasang kuat di alat dan di server; baud dan data/paritas/stop sama dengan isian; protokol sama. |
| `connection_refused` | Gagal terhubung: sambungan ditolak alat | Alat ditemukan di jaringan, tetapi menolak disambungkan. Biasanya fitur kirim hasil ke LIS di alat belum aktif, atau nomor port-nya berbeda. | Nomor port sama dengan port host/LIS di menu alat; fitur komunikasi host/LIS sudah diaktifkan; alat tidak sedang tersambung ke komputer atau program lain. |
| `host_unreachable` | Gagal terhubung: alamat alat tidak terjangkau | LIS tidak bisa menemukan alat di jaringan. Biasanya alamat IP salah, atau alat tidak berada di jaringan yang sama dengan server LIS. | Alamat IP alat benar (lihat menu jaringan di alat); alat dan server LIS di jaringan yang sama atau ada rute; minta tim IT memeriksa ping dan firewall. |
| `port_in_use` | Gagal terhubung: port sudah dipakai | Nomor port N sudah dipakai program lain di server LIS, jadi alat belum bisa menyambung lewat nomor itu. Pilih nomor port lain. | Pilih port lain lewat "Ubah pengaturan" lalu samakan di menu alat; pastikan alat lain di daftar tidak memakai port yang sama; minta admin server memeriksa program yang memakai port itu. |
| `serial_port_not_found` | Gagal terhubung: port serial tidak ditemukan | Kabel alat tidak terdeteksi di server LIS. Biasanya kabelnya belum tercolok, atau nama port-nya berubah. | Kabel serial/USB-serial tercolok ke server; nama port benar (Linux `/dev/ttyUSB0` atau `/dev/ttyS0`, Windows `COM1`…); setelah USB dicabut-pasang nama port bisa berubah. |
| `serial_permission_denied` | Gagal terhubung: izin membuka port serial ditolak | Kabel alat terdeteksi, tetapi LIS belum diberi izin memakainya. Admin server perlu memberi izin. | Admin server memberi izin port ke pengguna layanan LIS (Linux: grup `dialout`); port tidak sedang dibuka program lain. |
| `unknown` | Gagal terhubung | Terjadi masalah yang tidak dikenali saat menghubungkan alat. Coba sekali lagi; bila terulang, hubungi admin server. | Coba lagi sekali; bila berulang, catat waktunya dan hubungi admin server untuk memeriksa log layanan. |

Semua kode di atas menampilkan **Coba lagi** dan (untuk ADMIN) **Ubah pengaturan**, yang kembali ke form berisi
isian terakhir.

Kode kedelapan, `service_not_running` ("Layanan interfacing tidak berjalan"), muncul bila `POST` ditolak dengan
503 `LAYANAN_MATI` atau layanan berhenti di tengah tes. Penjelasannya: program penghubung alat di server LIS sedang
mati dan admin server perlu menyalakannya (`systemctl start lis-alat` atau `lis alat jalankan`). Di sini **tidak
ada** Coba lagi dan Ubah pengaturan, hanya Tutup, karena mencoba lagi tidak akan menolong.

Bila server LIS sendiri tidak bisa dihubungi (jaringan putus, 5xx lain), pop-up menampilkan "Tes koneksi tidak
dapat dijalankan" dengan pesannya, plus Tutup dan Coba lagi.

## Menutup pop-up, membatalkan, dan 409

| Keadaan | Tindakan | Akibat |
|---|---|---|
| Tes berjalan | **Batalkan** | `DELETE` terkirim; pop-up tetap terbuka menampilkan "Tes dibatalkan" sampai ditutup (Tutup / Hubungkan lagi). |
| Tes berjalan | **X** (label "Batalkan tes dan tutup") atau **Escape** | Sama dengan Batalkan (`DELETE`), "Tes dibatalkan" tampil sebentar (±1,2 detik), lalu pop-up tertutup sendiri. |
| Tes berjalan | Klik di luar pop-up | Diabaikan: tidak menutup, tidak membatalkan. |
| Tes berjalan, `DELETE` gagal | X / Escape / Batalkan | Pesan "Tes belum bisa dibatalkan: … Tes masih berjalan." tampil; pop-up tetap terbuka dan tes tetap dipantau. |
| Ditutup sebelum `POST` dijawab | X / Escape | Tes yang terlanjur dibuat dibatalkan di latar (`DELETE`), tidak dibiarkan berjalan. |
| Tahap akhir (berhasil, siap, gagal, dibatalkan) | X (label "Tutup jendela"), Escape, klik di luar, atau tombol footer | Pop-up tertutup tanpa permintaan apa pun. |

Alat yang tesnya dibatalkan **tetap tersimpan**. Alat baru tampil "Terputus" dengan keterangan bahwa tes dibatalkan
dan alat belum tersambung.

**409, tes lain sedang berjalan untuk alat yang sama** (misalnya dibuka petugas lain): pop-up menampilkan
pemberitahuan netral (biru, `role="dialog"`, bukan alertdialog) "Tes lain sedang berjalan untuk alat ini. Tunggu
sampai selesai." Tidak ada Coba lagi, hanya Tutup.

Fokus: saat pop-up terbuka, fokus ada di judulnya. Selama terbuka, Tab dan Shift+Tab berputar di dalam pop-up.
Setelah Coba lagi / Hubungkan lagi fokus kembali ke judul. Hasil akhir mendapat fokus, dan saat ditutup fokus
kembali ke tombol yang membuka pop-up.

## Flag `VITE_FITUR_KONEKSI_ALAT`

```ts
// src/features/koneksi-alat/flag.ts
export const FITUR_KONEKSI_ALAT = import.meta.env.MODE === 'mock' || import.meta.env.VITE_FITUR_KONEKSI_ALAT === 'true'
```

- **Mati secara bawaan.** Halaman Alat lab tampil seperti sebelum fitur ini (kartu alat, tambah alat lewat Master
  data) dan tidak memanggil endpoint baru apa pun. Test e2e `flag-mati.spec.ts` membuktikannya dengan membandingkan
  halaman per piksel terhadap screenshot halaman lama (screenshot 24).
- **Menyala otomatis** di mode demo `npm run dev:mock`.
- **Menyalakan di build sungguhan** (hanya setelah backend siap): variabel ini dibaca saat build, jadi build ulang
  frontend dengan nilainya, misalnya `VITE_FITUR_KONEKSI_ALAT=true npm run build`, atau tulis
  `VITE_FITUR_KONEKSI_ALAT=true` di berkas env build server. Mematikan lagi: hapus variabelnya, lalu build ulang.

## Mode mock dan test

### Skenario mock

Jalankan `npm run dev:mock`, lalu buka `/alat?scenario=<nama>`. Skenario diingat per tab (sessionStorage) sampai
diganti. Data alat fiktif; endpoint lama yang belum dimock (sesi, kategori, profil) tetap ke backend lokal. Mock
mempercepat waktu (±0,9 detik per langkah) walaupun pesannya menyebut 10 detik.

| Skenario | Yang terlihat |
|---|---|
| `alat_ok` | Tes berhasil: tiga langkah selesai. |
| `alat_lambat` | Tes berhasil, tiap langkah ±3 detik, untuk melihat tiap tahap dan mencoba Batalkan. |
| `alat_siap_menerima` | LIS sebagai server: port terbuka, alat belum menyambung ("Siap menerima data"). Coba di Hematologi 01. |
| `alat_timeout` | Kode `timeout`. |
| `alat_refused` | Kode `connection_refused`. |
| `alat_unreachable` | Kode `host_unreachable`. |
| `alat_port_terpakai` | Kode `port_in_use` (alat LIS sebagai server, mis. Hematologi 01). |
| `alat_serial_tidak_ada` | Kode `serial_port_not_found` (alat serial, Urinalisa 01). |
| `alat_serial_ditolak` | Kode `serial_permission_denied` (Urinalisa 01). |
| `alat_galat_lain` | Kode `unknown`. |
| `alat_layanan_mati` | `POST` ditolak 503 `LAYANAN_MATI` → "Layanan interfacing tidak berjalan". |

409 bisa dilihat dengan membuat tes lebih dulu (mis. dua tab dengan `alat_lambat` pada alat yang sama).

### Unit test (Vitest)

```bash
npm test                                    # seluruh suite
npx vitest run src/features/koneksi-alat src/api/instruments.test.ts src/mocks/instruments.test.ts src/views/AlatView.test.ts
```

| Berkas | Isi |
|---|---|
| `src/api/instruments.test.ts` | Adapter `GET /alat/status` ↔ layar, `POST/PUT /master/alat`, format port serial, pemetaan status, polling berhenti di tahap akhir. |
| `src/mocks/instruments.test.ts` | Kontrak mock per skenario, 409, 503, `DELETE`, pesan teknis tiap kode berbeda. |
| `src/features/koneksi-alat/formAlat.test.ts` | Validasi form per jenis koneksi. |
| `src/features/koneksi-alat/popupKoneksi.test.ts` | Teks langkah, status langkah, panduan per kode galat (penjelasan unik, tanpa istilah teknis). |
| `src/features/koneksi-alat/KoneksiAlat.test.ts` | Alur pop-up lengkap dengan jam palsu: semua hasil, menutup/membatalkan, label tombol X, fokus. |
| `src/views/AlatView.test.ts` | Halaman memakai satu permintaan `/alat/status` untuk banner, saringan, dan daftar. |

Vitest memakai paling banyak setengah jumlah CPU (`maxWorkers: '50%'` di `vite.config.ts`).

### End-to-end (Playwright)

```bash
npm run test:e2e:koneksi-alat
```

Tidak butuh backend. Playwright menyalakan dua server Vite sendiri: 5192 (mode mock) dan 5193 (flag mati). Browser
yang dipakai adalah Google Chrome yang terpasang (`channel: 'chrome'`, ganti lewat `PW_CHANNEL`).

| Spec | Isi |
|---|---|
| `alur.spec.ts` | Tambah alat TCP client sampai terhubung dan disorot; siap menerima; gagal + Ubah pengaturan; gagal + Coba lagi; Batalkan; Escape = `DELETE`; klik luar diabaikan; 409; layanan mati. |
| `keyboard.spec.ts` | Hanya keyboard dari "Tambah alat" sampai pop-up tertutup: fokus di judul, terkunci di pop-up, lalu kembali ke pemicu; Hubungkan dari baris + Escape. |
| `akses.spec.ts` | ADMIN (semua), ANALIS (tanpa Tambah/Ubah), DOKTER_PK (hanya melihat). |
| `a11y.spec.ts` | axe (WCAG 2.1 A/AA) pada daftar, form, form bergalat, dan tujuh hasil pop-up, di 1440x900 dan 390x844. |
| `reduced-motion.spec.ts` | Dengan `prefers-reduced-motion` tidak ada animasi berjalan; pembanding tanpa reduce. |
| `flag-mati.spec.ts` | Flag mati: halaman sama persis dengan screenshot 24, tanpa panggilan endpoint fitur. |

Cara membuat ulang screenshot pembanding 24 (hanya bila halaman lama memang berubah) ada di kepala
`e2e/koneksi-alat/flag-mati.spec.ts`.

> Jalankan Playwright selalu lewat script npm atau dengan `-c`. `npx playwright test` tanpa `-c` memakai
> `playwright.config.ts`, yaitu e2e yang butuh backend dan database lokal.

### Hasil test terakhir

24 Desember 2026, backend, dev server, dan `lis-pg-dev` dimatikan lebih dulu:

| Perintah | Hasil |
|---|---|
| `npx vitest run --reporter=dot` putaran 1 | 23 berkas, 247/247 lulus (20,9 detik) |
| `npx vitest run --reporter=dot` putaran 2 | 23 berkas, 247/247 lulus (19,5 detik) |
| `npx vitest run --reporter=dot` putaran 3 | 23 berkas, 247/247 lulus (20,5 detik) |
| `npm run typecheck` | bersih |
| `npm run test:e2e:koneksi-alat` | 34 lulus, 1 dilewati (generator pembanding screenshot 24), 1,4 menit |
| `npm run test:e2e` (kritis-wa, pembanding) | 45/45 lulus, 1,4 menit |

## Ketergantungan ke backend

Rincian kontrak untuk backend ada di [`api-requests.md`](api-requests.md), bagian **"2026-12-24 · Koneksi alat (tes
koneksi dan pop-up "Menghubungkan")"**. Ringkasnya:

- **Sudah ada dan dipakai apa adanya:** `GET /alat/status`, `POST/PUT /master/alat`, `GET /master/kategori`,
  `GET /alat/profil`.
- **Belum ada (usulan frontend):**
  - `POST`, `GET`, `DELETE /alat/{id}/connection-tests[/{test_id}]`;
  - tabel antrean tes yang dikerjakan **layanan interfacing** (`lis alat jalankan`), bukan proses API, karena port
    alat dipegang konektor di layanan;
  - kolom `kategori_id`;
  - framing serial di kolom `port`;
  - validasi IPv4/port di backend.

**Tes koneksi baru berfungsi sungguhan setelah endpoint `connection-tests` dan antrean di layanan interfacing
selesai.** Sampai saat itu fitur ini hanya berjalan di mode mock, dan flag harus tetap mati di build yang dipakai
lab.

## Batasan yang diketahui

- **Halaman khusus komputer.** Kerangka LIS (di luar halaman dokter `/dokter`) punya lebar minimum 1024px; di layar
  lebih sempit halaman bergulir mendatar. Pop-up menyesuaikan lebar layar. Ukuran 390x844 di e2e diuji sebagai
  **jendela peramban yang dipersempit, bukan emulasi HP** (`isMobile`). Dengan emulasi HP, viewport tata letak
  halaman selebar 1024px berbeda dari viewport visual, sehingga hasil uji klik tidak bermakna.
- **Alat FOLDER**, aktif/nonaktif alat, dan pemetaan kode tes diatur di Master data, bukan di form ini.
- **Hanya mock** sampai backend selesai (lihat bagian sebelumnya).
- **`kategori_id` hilang diam-diam** sampai backend menambah kolomnya. Teks jenis pemeriksaan sementara diambil dari
  bidang profil alat.
- **Framing serial:** `8N1` tidak ditulis ke kolom `port` (konektor backend sekarang membaca baud dengan `int()`).
  Framing lain (mis. `7E1`) ditulis, tetapi baru terbaca setelah backend mendukungnya. Jangan memakai framing selain
  8N1 sebelum itu.
- **Tes koneksi hanya menguji sambungan.** Tes tidak memeriksa pemetaan kode tes atau isi hasil. Jalankan satu sampel
  atau QC setelah alat baru tersambung.
- **Polling 1 detik**, belum SSE. Penggantinya cukup di `pantauTes` (`src/api/instruments.ts`).
- **Satu tes per alat pada satu waktu** (409 untuk tes kedua).

## Screenshot dan rekaman

Screenshot di [`screenshots/koneksi-alat/`](screenshots/koneksi-alat/), 1440x900 kecuali disebut lain, data fiktif,
dikompres lossless (oxipng).

| No | Berkas | Keterangan |
|---|---|---|
| 01 | `01-daftar-admin.png` | Daftar alat sebagai ADMIN: empat status, Tambah alat, Hubungkan/Uji koneksi, Ubah. |
| 02 | `02-daftar-analis.png` | Daftar sebagai ANALIS: tanpa Tambah alat dan Ubah. |
| 03 | `03-daftar-dokter-pk.png` | Daftar sebagai DOKTER_PK: tanpa kolom Aksi. |
| 04 | `04-form-kosong.png` | Form Tambah alat kosong. |
| 05 | `05-form-tcp-server.png` | Form, jenis koneksi TCP/IP LIS sebagai server. |
| 06 | `06-form-tcp-client.png` | Form, jenis koneksi TCP/IP LIS sebagai client. |
| 07 | `07-form-serial.png` | Form, jenis koneksi Serial RS-232. |
| 08 | `08-form-galat-wajib.png` | Galat isian wajib saat Simpan. |
| 09 | `09-form-galat-ip-port.png` | Galat format IP dan port. |
| 10 | `10-tersimpan.png` | Alat baru tetap tersimpan walau tesnya dibatalkan: "Terputus, tes koneksi dibatalkan; belum tersambung". |
| 11 | `11-form-ubah.png` | Form Ubah berisi pengaturan alat yang ada. |
| 12 | `12-menyambungkan.png` | Pop-up langkah 1 berjalan, log terbuka. |
| 13 | `13-tersambung.png` | Langkah 2 selesai dengan waktu respons. |
| 14 | `14-menyimpan.png` | Langkah 3 "Menyimpan pengaturan". |
| 15 | `15-berhasil.png` | Hasil berhasil terkoneksi dengan rincian. |
| 16 | `16-siap-menerima.png` | Hasil "Siap menerima data" (LIS sebagai server). |
| 17 | `17-gagal-timeout.png` | Gagal `timeout`: penjelasan, daftar periksa, Detail teknis. |
| 18 | `18-gagal-ditolak.png` | Gagal `connection_refused`. |
| 19 | `19-gagal-serial.png` | Gagal `serial_port_not_found`. |
| 20 | `20-layanan-mati.png` | Layanan interfacing tidak berjalan (tanpa Coba lagi). |
| 21 | `21-dibatalkan.png` | Tes dibatalkan lewat tombol Batalkan. |
| 22 | `22-tes-lain-berjalan.png` | 409: tes lain sedang berjalan (pemberitahuan netral). |
| 23 | `23-popup-hp.png` | Pop-up di jendela 390x844, tes berjalan. |
| 24 | `24-alat-lab-sebelum-fitur.png` | Halaman Alat lab sebelum fitur ini. Pembanding e2e flag mati sampai audit tata letak 29-12-2026; sekarang arsip, diganti 31. |
| 25 | `25-baris-baru-terhubung.png` | Baris yang baru tersambung: sorotan, penanda "Baru terhubung", toast. |
| 26 | `26-keyboard-form.png` | Keyboard saja: fokus terlihat di pilihan jenis koneksi pada form. |
| 27 | `27-keyboard-popup-fokus-judul.png` | Keyboard saja: pop-up dibuka dengan Enter, fokus di judul. |
| 28 | `28-popup-hp-gagal-detail-teknis.png` | Jendela 390x844, hasil gagal digulir sampai Detail teknis dan tombol. |
| 29 | `29-analis-gagal-tanpa-ubah.png` | ANALIS: hasil gagal tanpa Ubah pengaturan, Coba lagi tetap ada. |
| 30 | `30-dokter-pk-lihat-saja.png` | DOKTER_PK hanya melihat (diambil ulang untuk uji hak akses). |
| 31 | `31-alat-lab-flag-mati-tata-letak.png` | Pembanding e2e flag mati sejak audit tata letak 29-12-2026: sama dengan 24 ditambah tanda "menu masih bisa digulir" di bawah menu samping (T-02). |

Rekaman di `frontend/docs/screenshots/_rekaman/` (diabaikan git, tidak ikut repo; dibuat dengan screencast Chrome
dan `ffmpeg`):

- `koneksi-alat-tambah-sampai-terhubung.webm` / `.gif`: Tambah alat → Simpan → pop-up → berhasil → baris disorot.
- `koneksi-alat-keyboard-saja.webm` / `.gif`: alur yang sama hanya dengan keyboard, termasuk Tab di dalam pop-up.
