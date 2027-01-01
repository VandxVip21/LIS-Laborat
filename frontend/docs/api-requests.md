# Permintaan API ke tim backend

Frontend tidak mengubah backend. Kebutuhan endpoint baru dicatat di sini; fitur tetap jalan dengan API yang ada sampai endpoint tersedia.

## Ringkasan untuk backend (per 22-12-2026)

**Status kode backend WhatsApp (22-12-2026).** Belum ada endpoint WhatsApp, validation-links, atau webhook di
`backend/` maupun di branch remote mana pun (`origin/main`, `origin/feat/lis-inti`, `origin/feature/kritis-wa`, sudah
di-fetch). API WhatsApp akan dikerjakan dan disambungkan oleh rekan backend; sampai itu, semua kebutuhan di bawah
tetap terbuka dan kolom backend di [`api-mapping-wa.md`](api-mapping-wa.md) masih "Belum ada".

**Keputusan tahap uji coba (22-12-2026).** Dokter membuka tautan WA hanya untuk **melihat** hasil, **tanpa OTP**,
lalu memvalidasi dengan membalas WhatsApp. Ini **hanya untuk data dummy**. Frontend membaca `otp_required` dari
`GET /validation-links/:token` (tidak ada = `false`) dan, bila `false`, membuka hasil lewat endpoint baru
`POST /validation-links/:token/open`. OTP tetap ada di frontend dan aktif lagi begitu backend mengirim
`otp_required: true`, tanpa perubahan frontend. Rincian di "Endpoint halaman dokter".

Dua permintaan terbuka:

- **Nilai kritis dan validasi dokter via WhatsApp** (bagian 2026-12-21). Frontend selesai dan berada di balik flag
  build `VITE_FITUR_KRITIS_WA`, yang **mati secara bawaan**. Flag baru dinyalakan setelah semua butir *wajib* di
  bawah tersedia. Dokumen fitur: [`features/nilai-kritis-validasi-wa.md`](features/nilai-kritis-validasi-wa.md).
- **`GET /order/belum-selesai`** (bagian 2026-12-19) untuk dashboard serah terima shift. Tidak terkait flag;
  dashboard sudah jalan dengan `GET /order?tanggal=` dan punya batasan yang dijelaskan di bagiannya.

Permintaan baru **koneksi alat** (pop-up "Menghubungkan", flag `VITE_FITUR_KONEKSI_ALAT`, mati secara bawaan): tes
koneksi dijalankan layanan interfacing lewat antrean tes, plus kolom `kategori_id`, framing serial, dan validasi
IPv4/port. Rincian di bagian "2026-12-24 · Koneksi alat".

Permintaan baru **dashboard** (tampilan baru halaman Dashboard, flag `VITE_FITUR_DASHBOARD_BARU`, mati secara
bawaan): tiga kolom tambahan di `GET /laporan/dashboard` yang sudah ada, yaitu rincian nilai kritis yang belum
dilaporkan (tanpa nama pasien), jumlah kritis hari ini, dan (opsional) pasien order kemarin yang belum selesai. Tidak
ada endpoint baru. Rincian di bagian "2026-12-24 · Dashboard".

Cara cepat melihat perilaku yang diharapkan: `cd frontend && npm run dev:mock`, lalu ikuti "Panduan demo" di
dokumen fitur. Handler mock di `src/mocks/critical.ts` dan `src/mocks/validation.ts` adalah contoh hidup kontraknya
(bentuk respons, kode galat, perubahan status); tipe lengkap di `src/api/types.ts`.

### Urutan kebutuhan menurut prioritas

| No | Kebutuhan | Wajib sebelum flag | Rincian |
|---|---|---|---|
| 1 | Pemetaan nomor WhatsApp Dokter PK ke satu `User` `DOKTER_PK`, dan jadwal jaga (dokter jaga + cadangan per waktu). Dasar semua butir WA: tujuan kirim, OTP, pencocokan pengirim, `validated_by`. **Nomor: tersedia** sebagai kolom `users.no_wa` (format `62xxxxxxxxxx`, branch `feature/dokter-no-wa`, 29-12-2026). Jadwal jaga masih terbuka. | Wajib | "Validasi lewat balasan WhatsApp" butir 8; "Kebutuhan backend di luar endpoint" butir 4 |
| 2 | Endpoint layar lab: `GET /critical-cases?date=today`, `POST /critical-cases/:id/acknowledge`, `POST /critical-cases/:id/report` (Analis, Koordinator, Dokter PK), menulis ke data lapor-kritis yang sudah ada (satu jalur data). Koordinator eksplisit diizinkan di `lapor-kritis`. | Wajib | "Endpoint layar lab", "Pemetaan field", "Keputusan hak akses lapor nilai kritis" |
| 3 | Pengiriman WhatsApp (gateway, antrean, status `sent`/`read`/`failed` dari gateway) dan endpoint status: `GET /validation-requests?status=pending`, `GET /validation-requests/:id/wa-logs`, `POST /validation-requests/:id/resend-wa` (403 untuk selain Analis/Koordinator). | Wajib | "Endpoint status WhatsApp di lab", "Hak akses kirim ulang", "Usulan aturan isi pending" |
| 4 | Tautan dokter: `GET /validation-links/:token` dengan `otp_required`, `POST .../open` (tahap uji coba tanpa OTP, data dummy), lalu `GET /validation-requests/:id` dengan Bearer (selalu 200, membawa `decision`). `POST .../otp` dan `POST .../otp/verify` wajib sebelum go-live dengan data pasien asli, kecuali pengaman tautan pengganti dipilih (lihat "Tahap uji coba tanpa OTP"). | Wajib | "Endpoint halaman dokter" |
| 5 | Webhook balasan WhatsApp: simpan, parse, cocokkan pengirim + kode, terapkan `SETUJU` lewat `services/hasil.validasi` dan `ULANG` lewat `services/hasil.kembalikan`, kirim balasan konfirmasi. | Wajib | "Validasi lewat balasan WhatsApp" butir 1–7 |
| 6 | Penjadwal eskalasi: status `escalated` dan kirim otomatis ke dokter cadangan saat `escalation_due_at` lewat; berhenti pada `TERIMA` atau balasan sah. | Wajib | "Kebutuhan backend di luar endpoint" butir 5; balasan butir 7 |
| 7 | Audit semua langkah dengan jam server. | Wajib | "Kebutuhan backend di luar endpoint" butir 6; balasan butir 6 |
| 8 | `GET /validation-requests?order_id=` untuk panel "Catatan dokter (WhatsApp)" di detail hasil. | Wajib | "Endpoint status WhatsApp di lab" |
| 9 | Rewrite Caddy `/validasi/*` ke `validasi.html` (pemilik server, bukan kode backend). | Wajib | "Server: rewrite" |
| 10 | Audit "Tangani" pada eskalasi dan field `escalation_acknowledged_at/by`, supaya alarm eskalasi berhenti di semua PC dan tidak berbunyi lagi setelah muat ulang. | Sangat disarankan | "Audit Tangani pada eskalasi" |
| 11 | `CriticalCase.wa_status`; `order_id` dan `no_lab` di `PendingValidation`. | Disarankan | "Status WA per kasus", "Pertanyaan untuk backend" |
| 12 | SSE/WebSocket untuk `critical-cases`; ingat perangkat 12 jam setelah OTP. | Opsional | "Kebutuhan backend di luar endpoint" butir 7; balasan butir 9 |
| – | `GET /order/belum-selesai` (dashboard serah terima, terpisah dari fitur ini). | Tidak terkait flag | Bagian 2026-12-19 |

Di luar backend, flag juga menunggu SPO validasi lewat WhatsApp disetujui komite medis, nomor WhatsApp khusus LIS,
master batas nilai kritis terisi, dan uji manual di PC lab serta HP dokter. Daftar lengkapnya ada di "Checklist
kesiapan go-live" pada dokumen fitur.

### Pertanyaan terbuka

1. **Tautan setelah keputusan.** Tetap `active` sampai kedaluwarsa (usulan frontend, supaya dokter bisa melihat apa
   yang tercatat) atau langsung `used`? Frontend menangani keduanya.
2. **SETUJU yang ditolak `hasil.validasi`** (QC belum lulus, pemisahan tugas): nilai `wa_status` atau field apa yang
   dikirim, supaya lab tahu harus bertindak? Sekarang belum ada tampilan khusus.
3. **Kasus `new` melewati batas.** Kasus yang belum ditekan "Tangani" melewati `batas_lapor_kritis_menit`: perlu
   `escalated`, atau cukup banner "kritis terlambat lapor" yang sudah ada?
4. **Filter unit.** Perlukah `GET /critical-cases?date=today` difilter per unit/ruang untuk lab dengan beberapa
   bagian?
5. **`order_id` dan `no_lab` di `PendingValidation`**, supaya baris status WA bisa dibuka ke order-nya?
6. **Ingat perangkat 12 jam** setelah OTP: dipakai atau tidak? Bila dipakai, frontend perlu mengganti
   `credentials: 'omit'`; mohon dikabari lebih dulu.
7. **Laporan ganda.** Bila dua petugas menyimpan laporan untuk kasus yang sama hampir bersamaan (analis di modal
   alarm, Dokter PK di daftar), apakah laporan kedua ditolak 409 atau dicatat sebagai laporan tambahan? Frontend
   menampilkan pesan `detail` apa adanya.
8. **`GET /order/belum-selesai`**: setuju dengan bawaan `sejak` 7 hari dan isi "belum selesai + selesai belum
   lunas"?
9. **Tanpa OTP: nama dan bentuk `POST /validation-links/:token/open`.** Setuju dengan nama ini dan respons yang sama
   dengan `otp/verify` (`{ access_token, expires_at, request_id }`)? Bila backend sudah punya cara lain, kirim
   bentuknya; frontend cukup mengubah `doctorApi.open` dan mock.
10. **Pengaman go-live.** Untuk data pasien asli: OTP (bisa dikirim lewat WA yang sama), atau pengaman tautan
    pengganti (lihat "Tahap uji coba tanpa OTP")? Frontend mendukung keduanya lewat `otp_required`.

### Keputusan hak akses lapor nilai kritis (21-12-2026)

Alarm dan modal tetap hanya untuk Analis dan Koordinator. **Dokter PK boleh menangani dan melapor** dari halaman
Nilai kritis (dialog biasa, tanpa alarm). Admin hanya memantau. Mohon backend:

- `POST /critical-cases/:id/acknowledge` dan `POST /critical-cases/:id/report`: izinkan **Analis, Koordinator,
  dan Dokter PK**; tolak peran lain dengan 403.
- `POST /hasil/{id}/lapor-kritis`: **izinkan Koordinator**. Saat ini dependensi `verifikator`
  (`butuh_peran("ANALIS", "DOKTER_PK")`) sudah meloloskan Koordinator lewat `WARISAN` di `lis/core/auth.py`, tetapi
  tidak tertulis di endpoint dan tidak ada test-nya. Mohon dibuat eksplisit dan diberi test, supaya tidak hilang
  bila aturan warisan berubah.

## 2026-12-24 · Dashboard (rincian nilai kritis di "Perlu tindakan sekarang")

Untuk: tim backend (Mas Widi). Status: **USULAN FRONTEND**, belum ada di backend. Frontend berada di balik flag build
`VITE_FITUR_DASHBOARD_BARU` (mati secara bawaan, menyala otomatis di `npm run dev:mock`). Bisa dikerjakan paralel:
frontend sudah membaca kolom di bawah bila ada dan tetap berjalan bila belum ada.

- Adapter: `normalisasiLaporan` di `src/api/dashboard.ts` (kolom yang tidak ada atau bentuknya tidak dikenal dianggap
  belum tersedia).
- Contoh hidup: skenario mock `dashboard_ramai` (bentuk backend sekarang) dan `dashboard_ramai_rinci` (dengan
  kolom usulan) di `src/mocks/dashboard.ts`.
- Screenshot keduanya ada di `docs/screenshots/dashboard/`.

### Yang dipakai apa adanya

| Kebutuhan layar | Endpoint yang sudah ada |
|---|---|
| Semua angka dashboard | `GET /laporan/dashboard` (ADMIN, ANALIS, DOKTER_PK), tanpa perubahan arti kolom yang ada. |
| Keterangan alat terputus, tabel Alat lab | `GET /alat/status` |
| QC mana yang belum diinput / ditolak | `GET /qc/material` (`status_hari_ini`) |
| Hitungan sementara pasien order kemarin, panel serah terima | `GET /order?tanggal=` (sudah dimuat panel "Pasien belum selesai") |

### Kenapa perlu kolom baru

Saat ini `kritis` hanya berisi `belum_lapor`, `terlambat`, dan `batas_menit`. Akibatnya layar hanya bisa menulis
"Nilai kritis belum dilaporkan, sudah lewat batas lapor 30 menit" dan **"Detail belum tersedia"**. Petugas tidak tahu
pemeriksaan apa, pasien (no. RM) mana, dan sudah berapa lama. Tombol "Laporkan sekarang" juga belum bisa langsung
membuka order yang bersangkutan, jadi diarahkan ke daftar Hasil tahap isi.

Rincian **tidak** dirakit frontend dari `/hasil/daftar` atau `/critical-cases`: keduanya membawa nama pasien, dan
dashboard tampil di layar yang sering terlihat orang lain.

### Usulan: tiga kolom tambahan di `GET /laporan/dashboard`

**1. `kritis.belum_lapor_daftar[]`** (wajib untuk rincian). Satu baris per nilai kritis yang dihitung di
`kritis.belum_lapor`, yaitu himpunan yang sama dengan `peringatan()` di `lis/services/hasil.py` (semua tanggal).
Jumlah baris harus sama dengan `belum_lapor`.

| Kolom | Tipe | Isi |
|---|---|---|
| `hasil_id` | int | `Hasil.id` |
| `order_id` | int | `LabOrder.id`, untuk tombol ke `/hasil/order/:id` |
| `kode` | string | kode pemeriksaan (`LabTest.kode`) |
| `nama` | string | **nama pemeriksaan** (`LabTest.nama`), bukan nama pasien |
| `nilai` | string | nilai hasil seperti tersimpan |
| `satuan` | string \| null | satuan pemeriksaan |
| `no_rm` | string \| null | no. RM pasien |
| `ruang` | string \| null | unit/ruang pengirim order |
| `input_at` | datetime | `Hasil.input_at` (ISO, zona waktu ikut seperti kolom waktu lain) |
| `menit` | int | menit sejak `input_at` sampai waktu server saat respons dibuat |
| `terlambat` | bool | `menit > batas_menit`, aturan yang sama dengan `kritis.terlambat` |

Mohon **tidak** menyertakan nama pasien, NIK, tanggal lahir, atau alamat. Bila ikut terkirim, frontend membuangnya
(ada test-nya), tetapi sebaiknya tidak pernah keluar dari server. Urutan bebas; frontend mengurutkan dari `menit`
terbesar.

**2. `kritis.hari_ini`** (disarankan). `{ "jumlah": int, "dilaporkan": int }`: nilai kritis yang **diisi hari ini**
dan berapa di antaranya sudah dilaporkan. `_kritis(db, awal, akhir)` di `lis/services/laporan.py` sudah menghitung
`jumlah` dan `dilaporkan` untuk satu rentang; cukup dipanggil dengan `rentang_hari(hari_ini())`. Sampai kolom ini ada,
kotak "Nilai kritis" di bagian "Hari ini" menampilkan "N belum dilaporkan" dengan catatan "semua tanggal".

**3. `pasien_belum_selesai_kemarin`** (opsional). `int`: jumlah pasien (berbeda `pasien_id`) dengan order tanggal
kemarin (WIB) yang statusnya belum `SELESAI` dan bukan `BATAL`. Angka ini tampil di baris "Pasien order kemarin yang
belum selesai" di bawah alur sampel, dan menjadi tautan ke panel "Pasien belum selesai" di bawah dashboard.
`null` atau kolom tidak ada sama-sama berarti belum tersedia.

**Cara hitung sementara di frontend, sampai kolom ini ada** (`belumSelesaiKemarin` di `src/lib/serahTerima.ts`,
dipanggil `src/components/PasienBelumSelesai.vue`):

- Sumbernya `GET /order?tanggal=<kemarin>` yang memang sudah dimuat panel serah terima. Tidak ada permintaan
  tambahan.
- Yang diambil adalah order dengan tanggal `tgl_order` (WIB) = kemarin dan `status` bukan `SELESAI` atau `BATAL`.
- **Yang dihitung pasien, sama dengan usulan di atas.** `OrderRingkas` dari `/order` tidak membawa `pasien_id`, jadi
  frontend mengenali pasien dari `no_rm` (tanpa spasi di tepi): satu pasien dengan dua order kemarin terhitung 1.
- Order dengan `no_rm` kosong dihitung satu per satu menurut id order. Menurut skema `no_rm` wajib diisi, jadi ini
  hanya pengaman; selama No. RM unik per pasien, angka frontend sama dengan angka backend.
- Bila panel gagal memuat `/order`, angkanya kosong dan tautan bertuliskan "lihat daftar".
- Angka sementara ikut jadwal panel, yaitu dimuat ulang tiap 60 detik.
- Begitu backend mengirim `pasien_belum_selesai_kemarin`, angka backend yang dipakai dan hitungan sementara
  diabaikan (`barisKecilAlur` di `src/features/dashboard/logika.ts`), tanpa perubahan frontend.

### Contoh respons (hanya bagian yang berubah)

```json
{
  "tanggal": "2026-12-24",
  "kritis": {
    "belum_lapor": 1,
    "terlambat": 1,
    "batas_menit": 30,
    "belum_lapor_daftar": [
      {
        "hasil_id": 9001,
        "order_id": 9001,
        "kode": "K",
        "nama": "Kalium",
        "nilai": "6,8",
        "satuan": "mmol/L",
        "no_rm": "00-12-34",
        "ruang": "ICU",
        "input_at": "2026-12-24T08:18:00+07:00",
        "menit": 42,
        "terlambat": true
      }
    ],
    "hari_ini": { "jumlah": 3, "dilaporkan": 2 }
  },
  "pasien_belum_selesai_kemarin": 2
}
```

Tanpa nilai kritis yang belum dilaporkan: `"belum_lapor_daftar": []` (bukan `null`).

### Yang terjadi di layar setelah kolom ada

Tidak perlu perubahan frontend.

- Item nilai kritis menyebut pemeriksaan dan lamanya ("Nilai kritis Kalium belum dilaporkan, sudah 42 menit").
- Bila lebih dari satu: "3 nilai kritis belum dilaporkan, yang terlama 42 menit", dengan daftar per kasus.
- Tombol satu kasus langsung membuka `/hasil/order/:order_id` (bila flag nilai kritis WA mati).

### Pertanyaan untuk backend

1. `ruang`: dari `LabOrder.unit` (nama unit pengirim)? Bila order tanpa unit, kirim `null`.
2. Perlukah rincian dibatasi jumlahnya (misalnya 20 baris terlama) bila lab pernah punya banyak kasus belum dilaporkan
   dari hari-hari lalu? Frontend menampilkan semua baris yang dikirim.
3. `pasien_belum_selesai_kemarin`: setuju dihitung **per pasien** (berbeda `pasien_id`)? Hitungan sementara di
   frontend sudah per pasien lewat `no_rm` (lihat di atas). Bila ada kasus satu pasien dengan lebih dari satu No. RM
   (atau sebaliknya), mohon dikabari, karena hanya di kasus itu angka frontend dan backend bisa berbeda.

Dokumen fitur untuk tim frontend dan penguji: [`dashboard.md`](dashboard.md).

## 2026-12-24 · Koneksi alat (tes koneksi dan pop-up "Menghubungkan")

Untuk: tim backend (Mas Widi). Status: **USULAN FRONTEND**, belum ada di backend. Frontend berada di balik flag build
`VITE_FITUR_KONEKSI_ALAT` (mati secara bawaan, menyala otomatis di `npm run dev:mock`, pola sama dengan nilai
kritis). Contoh hidup kontrak: `src/mocks/instruments.ts`; tipe dan adapter: `src/api/instruments.ts`.

### Yang dipakai apa adanya

| Kebutuhan layar | Endpoint yang sudah ada |
|---|---|
| Daftar alat + status | `GET /alat/status` (ADMIN, ANALIS, DOKTER_PK). Frontend memetakan ke empat status: **Terhubung** (aktif + layanan hidup + `TERHUBUNG`), **Menunggu alat** (`MENUNGGU`), **Terputus** (`TERPUTUS`/`GALAT`, `status_ket` ditampilkan), **Nonaktif** (`aktif = false`). Bila `layanan_hidup = false`, semua tampil Terputus dan banner "Layanan interfacing tidak berjalan" muncul. |
| Tambah / ubah alat | `POST /master/alat`, `PUT /master/alat/{id}` (ADMIN). Aktif/nonaktif dan pemetaan kode tetap di Master data. |
| Jenis pemeriksaan (pilihan) | `GET /master/kategori` |
| Profil alat (opsional) | `GET /alat/profil` |

Alat `FOLDER` tetap tampil di daftar, tetapi tanpa tombol Hubungkan/Uji koneksi; setelannya tetap di Master data.

### Wajib: arsitektur tes koneksi

1. **Tes koneksi dijalankan oleh layanan interfacing (`lis alat jalankan`), bukan oleh proses API.** Port TCP server
   dan port serial sudah dipegang konektor di layanan; bila API ikut membuka port yang sama, keduanya bentrok. API
   hanya perantara: menulis satu baris ke **tabel antrean tes** (mis. `alat_tes_koneksi`: id, alat_id, diminta_oleh,
   tahap, kode_galat, pesan_galat, latensi_ms, tersambung_pada, log JSON, dibuat, selesai) lalu membaca baris itu
   untuk `GET`.
2. **Layanan mengambil tes secepatnya**, tidak menunggu siklus sinkron 15 detik: `LISTEN/NOTIFY` Postgres
   (API mengirim `NOTIFY alat_tes`) atau memeriksa antrean tiap 1 detik. Pengguna menunggu di pop-up; jeda 15 detik
   terlihat seperti macet.
3. **Langkah 3 "Menyimpan pengaturan"** artinya layanan menjalankan konektor permanen dengan setelan baru (memulai
   ulang konektor alat itu) dan mencatat hasil tes terakhir. Tahap `done` baru dikirim setelah konektor baru jalan.
4. **Batas waktu** diatur di konfigurasi backend (usulan `ALAT_TES_BATAS_DETIK`, bawaan 10) dan dikirim di
   `timeout_seconds`; frontend tidak menetapkan angkanya sendiri.

### Wajib: kolom dan validasi

5. **Kolom `kategori_id`** (FK ke `kategori`, boleh null) di tabel `alat`, di `AlatTulis`/`AlatBaca`, dan di
   `GET /alat/status`. Sekarang Pydantic mengabaikan field tak dikenal, jadi `kategori_id` yang dikirim frontend
   **hilang diam-diam**. Bila kosong, frontend memakai `bidang` dari profil alat untuk teks jenis pemeriksaan.
6. **Format framing serial** di kolom `port`: `<perangkat>@<baud>[:<data><paritas><stop>]`, contoh
   `/dev/ttyUSB0@9600`, `COM3@19200:7E1`. Tanpa bagian framing berarti `8N1` (sama dengan sekarang). Konektor serial
   perlu membaca bagian ini (`bytesize`, `parity`, `stopbits` di pyserial). Sampai backend mendukungnya, frontend
   **tidak menulis** `:8N1` karena `int("9600:8N1")` di konektor sekarang akan gagal; framing selain 8N1 tetap ditulis.
7. **Validasi di backend** (422 dengan `detail` yang bisa dibaca pengguna), aturannya sama dengan frontend
   (`src/lib/jaringan.ts`):
   - `TCP_CLIENT`: `host` IPv4 (empat oktet 0–255, tanpa nol di depan), `port` bilangan 1–65535.
   - `TCP_SERVER`: `port` 1–65535; `ip_diizinkan` tetap memakai validasi yang sudah ada.
   - `SERIAL`: pola di butir 6, baud bilangan positif.
   - `protokol` untuk form ini: `ASTM` atau `HL7`.
   - Usulan tambahan: tolak `TCP_SERVER` dengan port yang sudah dipakai alat aktif lain (409).

### Endpoint baru

| Metode dan path | Peran | Keterangan |
|---|---|---|
| `POST /alat/{id}/connection-tests` | ADMIN, ANALIS (KOORDINATOR mewarisi) | Membuat tes di antrean. 201 `{ "test_id": "…", "timeout_seconds": 10 }`. 404 alat tidak ada; 422 alat `FOLDER`; 409 bila tes lain untuk alat ini masih berjalan; 503 `{ "detail": "…", "kode": "LAYANAN_MATI" }` bila denyut layanan lewat `BATAS_DENYUT`. Dicatat di audit. |
| `GET /alat/{id}/connection-tests/{test_id}` | ADMIN, ANALIS | Keadaan tes (bentuk di bawah). Frontend memanggil tiap 1 detik dengan header `X-Lis-Latar` (tidak memperpanjang sesi). SSE boleh menyusul; frontend sudah memisahkan polling di `pantauTes`. |
| `DELETE /alat/{id}/connection-tests/{test_id}` | ADMIN, ANALIS | Membatalkan tes yang belum selesai, 204. Tes yang sudah selesai: tetap 204 tanpa perubahan. Alat tetap tersimpan; layanan kembali ke konektor lama, atau status `TERPUTUS` "Belum tersambung" untuk alat baru. |

DOKTER_PK hanya melihat daftar (403 untuk tiga endpoint di atas).

```json
{
  "test_id": "tes-103-1",
  "stage": "connected",
  "started_at": "2026-12-24T07:00:00Z",
  "timeout_seconds": 10,
  "latency_ms": 38,
  "connected_at": "2026-12-24T07:00:01Z",
  "error_code": null,
  "error_message": null,
  "log": [
    { "at": "2026-12-24T07:00:00Z", "text": "Tes koneksi diterima layanan interfacing" },
    { "at": "2026-12-24T07:00:00Z", "text": "Menyambungkan koneksi ke 192.168.10.41:5200" },
    { "at": "2026-12-24T07:00:01Z", "text": "Sambungan TCP terbuka, alat membalas ENQ dengan ACK (38 ms)" }
  ]
}
```

**Tahap (`stage`)**

| Tahap | Arti | Akhir? |
|---|---|---|
| `connecting` | Layanan mulai: TCP client menyambung ke IP:port alat; TCP server membuka port dan menunggu alat; serial membuka port. | |
| `connected` | Alat menjawab (sambungan TCP terbuka dan/atau ENQ dibalas ACK). Isi `latency_ms` dan `connected_at`. | |
| `saving` | Konektor permanen dijalankan dengan setelan baru, hasil tes dicatat. | |
| `done` | Berhasil; status alat `TERHUBUNG`. | ya |
| `ready` | **Hanya TCP server**: port terbuka dengan benar tetapi alat belum menyambung dalam batas waktu. Ini **bukan gagal**: konektor tetap berjalan dan setelan tersimpan, status alat `MENUNGGU`. Frontend menampilkan "Siap menerima data" (kuning) dengan petunjuk menjalankan satu sampel. | ya |
| `failed` | Gagal; isi `error_code` dan `error_message` (alasan teknis singkat, mis. errno dan alamat). Status alat `TERPUTUS` atau `GALAT` dengan `status_ket` = alasan itu. | ya |
| `cancelled` | Dibatalkan lewat `DELETE`. | ya |

**Kode galat (`error_code`)**: frontend menulis sendiri penjelasan sederhana untuk petugas lab dan daftar "Periksa
hal berikut" per kode. `error_message` ditampilkan apa adanya di bawahnya, kecil, berlabel "Detail teknis" (untuk
admin/IT), jadi boleh teknis tetapi **tidak boleh memuat rahasia** (DSN, token, kata sandi).

| Kode | Kapan |
|---|---|
| `timeout` | Alat tidak menjawab dalam `timeout_seconds` (TCP client/serial). Contoh `error_message`: "Tidak ada balasan ACK atas ENQ dari 192.168.10.41:5200 dalam 10 detik." |
| `connection_refused` | TCP client: alamat menolak sambungan (`ConnectionRefusedError`). |
| `host_unreachable` | TCP client: tidak ada rute ke host (`EHOSTUNREACH`/`ENETUNREACH`). |
| `port_in_use` | TCP server: port di server LIS sudah dipakai (`EADDRINUSE`). |
| `serial_port_not_found` | Serial: perangkat tidak ada. |
| `serial_permission_denied` | Serial: layanan tidak punya izin (mis. user belum di grup `dialout`). |
| `service_not_running` | Layanan berhenti di tengah tes (pengganti 503 bila sudah terlanjur dibuat). |
| `unknown` | Galat lain; `error_message` berisi ringkasan teknis (jenis galat), rincian lengkap cukup di log layanan. |

Skenario mock untuk melihat tiap keadaan (`?scenario=`): `alat_ok`, `alat_timeout`, `alat_refused`,
`alat_unreachable`, `alat_port_terpakai`, `alat_serial_tidak_ada`, `alat_serial_ditolak`, `alat_galat_lain`,
`alat_lambat` (±3 detik per langkah), `alat_siap_menerima`, `alat_layanan_mati`. Mock mempercepat waktu (±1 detik per
langkah) walaupun pesannya menyebut 10 detik.

---

## 2026-12-19 · `GET /api/v1/order/belum-selesai` · GET

**Alasan.** Dashboard serah terima shift menampilkan pasien yang ordernya belum selesai. Saat ini frontend memanggil
`GET /order?tanggal=` dua kali (kemarin dan hari ini, WIB) lalu menyaring status di browser. Akibatnya:

- order yang lebih lama dari kemarin dan masih menggantung (misalnya sampel tertunda dua hari) tidak tampil;
- `GET /order` dibatasi 300 baris per tanggal, sehingga pada hari ramai order yang belum selesai bisa terpotong;
- order yang sudah selesai ikut terkirim walaupun langsung dibuang.

**Contoh request**

```
GET /api/v1/order/belum-selesai?sejak=2026-12-12
```

`sejak` opsional (default 7 hari ke belakang). Hak akses sama dengan `GET /order` (semua pengguna aktif).
Isi: semua order dengan status selain `SELESAI` dan `BATAL`, ditambah order `SELESAI` yang belum lunas (untuk kasir).

**Contoh response** (bentuk sama dengan `OrderRingkas`, supaya frontend cukup mengganti sumber data)

```json
[
  {
    "id": 812,
    "no_lab": "26120045",
    "status": "PROSES",
    "prioritas": "CITO",
    "tgl_order": "2026-12-18T21:40:00Z",
    "pasien_nama": "Agus Salim",
    "no_rm": "RM-001045",
    "unit_nama": "ICU",
    "pemeriksaan": "DL, GDS",
    "lunas": true
  }
]
```

**Dipakai di:** `src/components/PasienBelumSelesai.vue` (sumber data) dan `src/lib/serahTerima.ts` (pengelompokan, tidak berubah).

---

## 2026-12-21 · Nilai kritis dan validasi online dokter via WhatsApp

Frontend sudah dibuat dan berjalan dengan mock MSW (`npm run dev:mock`). Rincian layar dan skenario demo ada di
[`features/nilai-kritis-validasi-wa.md`](features/nilai-kritis-validasi-wa.md); tipe lengkap ada di
`src/api/types.ts`. Semua path di bawah berawalan `/api/v1`. Nama field bahasa Inggris snake_case sesuai kontrak;
field bertanda **USULAN FRONTEND** tidak disebut di kontrak awal dan perlu dikonfirmasi.

Layar baru berada di balik flag `VITE_FITUR_KRITIS_WA`. Selama flag mati, dialog lapor kritis lama di halaman Hasil
(`POST /hasil/{id}/lapor-kritis`) tetap dipakai, jadi backend bisa dibangun bertahap.

### Keputusan yang mengikat backend

1. **Route tautan WhatsApp: `/validasi/:token`.** Pesan WA ke dokter berisi
   `https://<host-lis>/validasi/<token>`. Route `/v/:kode` sudah dipakai QR di lembar hasil cetak dan **tidak boleh
   diubah**. Token hanya pengenal tautan; tautan itu sendiri tidak membuka data pasien sebelum OTP benar.
   **Pengecualian tahap uji coba (22-12-2026):** bila `otp_required` false, tautan membuka hasil tanpa OTP; hanya
   boleh dengan data dummy.
2. **Satu jalur data.** `/critical-cases` bukan tabel baru yang terpisah, melainkan tampilan atas data yang sudah
   ada: hasil dengan flag kritis (`hasil.flag` di `KRITIS`) dan catatan lapor-nya (`NilaiKritisLapor`).
   `POST /critical-cases/:id/report` menulis ke tempat yang sama dengan `POST /hasil/{id}/lapor-kritis`
   (termasuk `cek_read_back` dan audit `LAPOR_KRITIS`). Balasan WhatsApp `SETUJU` **sama dengan validasi Dokter PK
   yang sudah ada** (`services/hasil.validasi`), termasuk pemisahan tugas dan cek QC sebelum validasi; balasan
   `ULANG` sama dengan pengembalian yang sudah ada (`services/hasil.kembalikan`).
3. **Batas eskalasi memakai setelan `batas_lapor_kritis_menit`** (bawaan 30, rentang 5–240), setelan yang sama
   dengan banner "kritis terlambat lapor". Frontend tidak menyimpan angka sendiri: backend mengisi
   `escalation_due_at` dan frontend hanya membandingkannya dengan jam sekarang.
4. **Dokter memutuskan lewat balasan WhatsApp, bukan tombol web** (perubahan tahap 4). Halaman `/validasi/:token`
   hanya menampilkan hasil dan status. `POST /validation-requests/:id/approve` dan `POST .../request-rerun`
   **dihapus dari kontrak frontend** dan tidak perlu dibuat. Rincian di bagian "Validasi lewat balasan WhatsApp".

### Pemetaan field ke data yang sudah ada

| `CriticalCase` | Sumber yang ada |
|---|---|
| `id` | id hasil (`hasil.id`) |
| `patient.name`, `patient.mrn`, `patient.ward` | pasien order dan unit pengirim |
| `parameter`, `value`, `unit`, `critical_low`, `critical_high` | nama test, nilai, satuan, batas kritis master test |
| `resulted_at` | waktu hasil masuk |
| `handled_at` | **baru**: waktu analis menekan "Tangani" (respons pertama) |
| `reported_at` | `NilaiKritisLapor.waktu_lapor` |
| `doctor_validated_at` | `hasil.validated_at` |
| `escalation_due_at` | `reported_at + batas_lapor_kritis_menit`; `null` bila belum dilaporkan atau sudah divalidasi |
| `status` | turunan: `new` (belum Tangani), `handled` (Tangani, belum lapor), `awaiting_doctor` (sudah lapor, belum validasi), `escalated` (`awaiting_doctor` dan sekarang > `escalation_due_at`), `done` (sudah validasi) |

| `CriticalReportBody` | `LaporKritis` yang ada |
|---|---|
| `receiver_name` | `dilaporkan_ke` |
| `method`: `phone` / `in_person` / `whatsapp` | `via`: `TELEPON` / `LANGSUNG` / `WA` |
| `read_back` (wajib `true`) | `read_back` |
| `reported_at` | `waktu_lapor` |
| `actions[]` (`report_dpjp`, `call_ward`, `rerun`), `receiver_role`, `note` | **kolom baru** di `NilaiKritisLapor` |

### Endpoint layar lab

**`GET /critical-cases?date=today`** → `CriticalCase[]`. Hak akses: Analis, Koordinator, Admin, Dokter PK.
Dipanggil tiap 15 detik oleh setiap layar yang terbuka, jadi perlu ringan (indeks pada waktu hasil dan flag).
"Hari ini" = tanggal WIB, ditambah kasus hari sebelumnya yang belum `done`.

```json
[{
  "id": 9003, "status": "new",
  "patient": { "name": "Pasien Contoh 03", "mrn": "CONTOH-0003", "ward": "Rawat Inap Melati" },
  "parameter": "Hemoglobin", "value": "5.4", "unit": "g/dL", "critical_low": 6, "critical_high": 20,
  "resulted_at": "2026-12-21T10:44:11Z", "handled_at": null, "reported_at": null,
  "doctor_validated_at": null, "escalation_due_at": null
}]
```

Hak akses `acknowledge` dan `report`: Analis, Koordinator, dan Dokter PK (lihat "Keputusan hak akses lapor nilai
kritis" di ringkasan atas).

**`POST /critical-cases/:id/acknowledge`** body `{}` → `{ "handled_at": "..." }`. Untuk kasus `new`, mengisi
`handled_at` dan mengubah status menjadi `handled`. Bila dipanggil lagi, `handled_at` pertama dipertahankan.
404 bila kasus tidak ada.

**`POST /critical-cases/:id/report`** body `CriticalReportBody` → `CriticalCase` yang sudah diperbarui
(**USULAN FRONTEND**). Galat yang sudah ditangani frontend (pesan `detail` ditampilkan apa adanya):

| Kode | Kapan |
|---|---|
| 409 | Status masih `new` ("Tekan Tangani dulu") atau sudah `done` |
| 422 | `actions` kosong, `receiver_name` kosong, `read_back` bukan `true`, `reported_at` tidak valid atau sebelum `resulted_at` |

### Audit "Tangani" pada eskalasi (diminta koordinator untuk audit)

Saat ini, menekan "Tangani" pada eskalasi hanya diingat di memori layar. Kalau halaman dimuat ulang, alarm eskalasi
berbunyi lagi, dan tidak ada catatan siapa yang merespons. Diminta:

- `POST /critical-cases/:id/acknowledge` pada kasus `escalated` **mencatat audit** `TANGANI_ESKALASI` (petugas,
  waktu, id hasil, `escalation_due_at` yang direspons). Status tetap `escalated` sampai dokter memvalidasi.
- `CriticalCase` ditambah (**USULAN FRONTEND**):
  `"escalation_acknowledged_at": "2026-12-21T11:02:00Z" | null` dan
  `"escalation_acknowledged_by": "Analis Contoh" | null`, berlaku untuk `escalation_due_at` yang sedang berjalan.
  Dengan field ini frontend berhenti membunyikan alarm eskalasi di semua PC, bukan hanya di PC yang menekan.

### Endpoint status WhatsApp di lab (tahap 3)

**`GET /validation-requests?status=pending`** → `PendingValidation[]`
(`id`, `patient_name`, `mrn`, `ward`, `priority`: `critical`/`normal`, `wa_status`, `doctor_name`,
`waiting_minutes`, `escalation_due_at`, `last_reply_summary`). Nilai `wa_status` (**USULAN FRONTEND**): `queued`,
`sent`, `read`, `acknowledged` (dokter membalas TERIMA atau CATATAN, belum memutuskan), `reply_unrecognized`
(balasan terakhir dokter tujuan tidak terbaca), `failed`, `approved`, `rerun_requested`, `expired`.

`last_reply_summary` (**USULAN FRONTEND**) = balasan terakhir yang cocok dari dokter tujuan, atau `null`:

```json
{ "command": "approve", "text": "SETUJU D2R6 Sesuai klinis.", "note": "Sesuai klinis.",
  "received_at": "2026-12-21T11:12:00Z", "from_masked": "0812-****-7890" }
```

`command`: `approve` | `rerun` | `note` | `ack` | `unrecognized`. `note` = teks setelah kode (catatan untuk
SETUJU/CATATAN, alasan untuk ULANG), `null` bila tidak ada.

**`GET /validation-requests/:id/wa-logs`** → `WaLog[]`, terbaru dulu (**USULAN FRONTEND**). Berisi pesan keluar
(`direction: "out"`) dan balasan masuk (`direction: "in"`):

```json
[{ "id": 7, "at": "2026-12-21T11:14:00Z", "direction": "in", "doctor_name": "dr. Contoh Jaga, Sp.PK",
   "masked_phone": "0812-****-7890", "status": "read", "resent_by": null, "error": null,
   "raw_text": "SETUJU A7K2", "parsed_command": "approve", "from_masked": "0857-****-1234",
   "matched": false, "reason": "Balasan dari nomor tidak dikenal – diabaikan" },
 { "id": 1, "at": "2026-12-21T10:50:00Z", "direction": "out", "doctor_name": "dr. Contoh Jaga, Sp.PK",
   "masked_phone": "0812-****-7890", "status": "failed", "resent_by": null,
   "error": "Nomor tidak terdaftar di WhatsApp" }]
```

Untuk balasan masuk: `raw_text` apa adanya, `parsed_command` (`null` bila tidak terbaca), `from_masked` nomor
pengirim tersamar, `matched` true bila diterapkan ke permintaan dan false bila diabaikan, `reason` alasan diabaikan
(mis. "Balasan dari nomor tidak dikenal – diabaikan", "A7K2 sudah diputuskan oleh … – diabaikan").

Nomor telepon **selalu disamarkan di server**; frontend tidak pernah menerima nomor utuh.

**`GET /validation-requests?order_id=:id`** (**USULAN FRONTEND**, sesi petugas) → daftar permintaan validasi WA untuk
satu order, untuk panel baca-saja "Catatan dokter (WhatsApp)" di detail hasil. Daftar kosong bila order tidak punya
permintaan WA (panel tidak tampil).

```json
[{ "id": 7004, "reply_code": "D2R6", "doctor_name": "dr. Contoh Jaga, Sp.PK", "wa_status": "approved",
   "decision": { "status": "approved", "by": "dr. Contoh Jaga, Sp.PK", "at": "2026-12-21T11:12:00Z", "is_self": false },
   "notes": [{ "text": "Sesuai klinis.", "by": "dr. Contoh Jaga, Sp.PK", "at": "2026-12-21T11:12:00Z", "source": "whatsapp" }] }]
```

**`POST /validation-requests/:id/resend-wa`** body `{ "target": "same" | "backup" }` → `PendingValidation` yang
diperbarui (**USULAN FRONTEND**). `backup` = dokter cadangan dari jadwal jaga. `resent_by` di log = petugas yang
login. 404 / 422 bila target tidak dikenal.

### Endpoint halaman dokter `/validasi/:token` (tahap 4)

Dipanggil tanpa cookie sesi LIS (`credentials: 'omit'`). Setelah OTP benar (atau setelah tautan dibuka saat
`otp_required` false), akses memakai header `Authorization: Bearer <access_token>`.

| Endpoint | Respons | Galat |
|---|---|---|
| `GET /validation-links/:token` | `{ status: active/expired/used/revoked, priority, expires_at, otp_required }`, tanpa data pasien. `otp_required` (**USULAN FRONTEND**) boleh tidak dikirim; tidak ada = `false` | 404 token tidak dikenal |
| `POST /validation-links/:token/open` body `{}` (**USULAN FRONTEND**, hanya bila `otp_required` false) | `{ access_token, expires_at, request_id }`, sama dengan `otp/verify` | 410 tautan tidak aktif; 403 bila tautan ini memerlukan OTP |
| `POST /validation-links/:token/otp` | `{ masked_phone, resend_after_seconds }` | 410 tautan tidak aktif |
| `POST /validation-links/:token/otp/verify` body `{ code }` | `{ access_token, expires_at, request_id }` | 401 `{ detail, attempts_left }` |
| `GET /validation-requests/:id` (Bearer) | `ValidationRequestDetail`, **selalu 200** termasuk setelah diputuskan | 401 sesi berakhir, 410 tautan tidak aktif |

Halaman memanggil `GET /validation-requests/:id` sekali setelah akses didapat (OTP benar atau tautan dibuka), lalu
**tiap 10 detik** dan saat dokter kembali ke tab browser, selama hasil terbuka. Mohon ringan (tanpa query berat per
panggilan).

#### Tahap uji coba tanpa OTP (keputusan 22-12-2026)

Alur frontend: `GET /validation-links/:token` → bila `active` dan `otp_required` bukan `true` →
`POST /validation-links/:token/open` → `GET /validation-requests/:id` dengan Bearer. Halaman menampilkan label kecil
"Mode uji coba" selama `otp_required` false. Bila `otp_required` true, alur OTP lama dipakai tanpa perubahan.
Muat ulang halaman atau keluar otomatis memanggil `open` lagi (token akses tetap hanya di memori).

`open` dipakai sebagai POST (bukan token akses di respons `GET`) supaya tidak tersimpan di cache atau log proxy, dan
supaya backend punya satu titik untuk **mencatat setiap pembukaan** (waktu, IP, user agent, id permintaan).

**Hanya untuk data dummy.** Sebelum go-live dengan data pasien asli, backend wajib menyediakan salah satu:

- **OTP** (`otp_required: true`), boleh dikirim lewat WhatsApp yang sama; atau
- **Pengaman tautan pengganti**, semuanya: token acak panjang (minimal 128 bit, tidak bisa ditebak), masa berlaku
  pendek, tautan mati setelah dokter membalas (`used`), terikat ke satu dokter dan satu permintaan, dan log setiap
  kali tautan dibuka.

`ValidationRequestDetail.results[].history` berisi paling banyak 3 hasil terakhir parameter yang sama, terbaru dulu.
Field tambahan (**USULAN FRONTEND**):

```json
{
  "decision": { "status": "pending", "by": null, "at": null, "is_self": false },
  "reply_code": "A7K2",
  "wa_reply_number": "6281100000000",
  "doctor_reply": { "command": "approve", "text": "SETUJU A7K2 Sesuai klinis.", "note": "Sesuai klinis.",
                    "received_at": "2026-12-21T11:12:00Z", "from_masked": "0812-****-7890" },
  "notes": [{ "text": "Sesuai klinis.", "by": "dr. Contoh Jaga, Sp.PK", "at": "2026-12-21T11:12:00Z", "source": "whatsapp" }]
}
```

- `decision.status`: `pending` | `approved` | `rerun_requested`; `by` dan `at` siapa dan kapan; `is_self` true bila
  diputuskan dokter pemilik `access_token` ini. **Tidak memakai 409 pada GET**: bila `status` bukan `pending` dan
  `is_self` false, frontend menampilkan layar "Hasil sudah divalidasi dokter lain" (siapa, jam) dan membuang data
  pasien dari memori.
- `reply_code`: kode pendek unik per permintaan, huruf besar + angka tanpa karakter mirip (mis. tanpa O/0, I/1).
- `wa_reply_number`: nomor WhatsApp LIS tujuan balasan, angka saja dengan kode negara (dipakai untuk `wa.me`).
- `doctor_reply`: balasan terakhir yang cocok dari dokter ini, `null` bila belum ada.
- `notes`: catatan dokter pada permintaan ini, terlama dulu; `source` `whatsapp` atau `app`.

**Usulan: tautan tetap bisa dibuka setelah keputusan sampai kedaluwarsa**, supaya dokter bisa melihat apa yang
tercatat (status Disetujui/Diminta ulang dan catatannya). Artinya `GET /validation-links/:token` tetap `active` setelah
keputusan dokter sendiri; `used` hanya dipakai bila backend memutuskan tautan ditutup setelah keputusan. Mohon
konfirmasi pilihan backend.

### Kebutuhan backend di luar endpoint

1. **Pengiriman WhatsApp**: gateway WA, antrean kirim, pembaruan status `sent`/`read`/`failed` dari webhook
   gateway, pesan galat gateway disimpan untuk `wa-logs`. Isi pesan WA **tanpa data pasien**: cukup pemberitahuan
   dan tautan `/validasi/<token>`.
2. **Token tautan**: acak, tidak bisa ditebak, terikat ke satu permintaan validasi, kedaluwarsa, `revoked` bila
   dibatalkan lab, dan `used` bila backend memilih menutup tautan setelah keputusan (lihat usulan di atas).
3. **OTP** (wajib sebelum go-live dengan data asli kecuali pengaman tautan pengganti dipilih; tahap uji coba tanpa
   OTP): 6 digit ke nomor dokter yang dituju (`users.no_wa`), masa berlaku singkat, batas percobaan (mock: 3) dan jeda kirim
   ulang (`resend_after_seconds`). `access_token` berumur pendek dan hanya berlaku untuk `request_id` itu.
4. **Jadwal jaga Dokter PK**: dokter jaga dan dokter cadangan per waktu, sumber `doctor_name` dan tujuan
   `target: backup`.
5. **Penjadwal eskalasi**: saat `escalation_due_at` lewat tanpa validasi, kirim WA ke dokter cadangan dan tandai
   kasus `escalated`. Frontend tidak menghitung status sendiri: alarm eskalasi hanya berbunyi bila API mengirim
   `status: "escalated"` (mock mensimulasikan perubahan ini pada `GET /critical-cases`).
6. **Log audit semua waktu**: hasil keluar, Tangani, Tangani eskalasi, lapor (dengan penerima dan read-back),
   kirim/kirim ulang WA (siapa), OTP diminta/salah/benar, setiap balasan WA masuk (lihat "Audit balasan"),
   keputusan dokter. Semua waktu dari jam server.
7. **Opsional, nanti**: SSE atau WebSocket untuk `critical-cases` supaya kasus yang sudah ditangani hilang dari PC
   lain seketika, bukan menunggu polling berikutnya (sekarang paling lama ±15 detik).

### Pertanyaan untuk backend

Semua pertanyaan terbuka, termasuk yang muncul di bagian lain, dikumpulkan di "Ringkasan untuk backend" di atas.

- Apakah kasus `new` yang belum ditekan "Tangani" melewati `batas_lapor_kritis_menit` juga perlu `escalated`, atau
  cukup banner "kritis terlambat lapor" yang sudah ada?
- `GET /critical-cases?date=today`: perlukah filter per unit/ruang untuk lab dengan beberapa bagian?
- **USULAN FRONTEND**: tambahkan `order_id` dan `no_lab` ke `PendingValidation` agar baris status WA bisa dibuka ke
  halaman input hasil order yang sama.

### Usulan aturan isi `GET /validation-requests?status=pending` (ditetapkan backend)

Frontend **tidak memfilter** apa pun berdasarkan shift atau umur; semua baris yang dikirim API ditampilkan. Usulan
aturan untuk backend (keputusan 2026-12-21: backend yang menetapkan):

| `wa_status` | Tetap ikut dalam `pending` sampai |
|---|---|
| `queued`, `sent`, `read`, `acknowledged`, `failed` | dokter memutuskan atau tautan kedaluwarsa |
| `reply_unrecognized` | dokter mengirim balasan yang terbaca (status berganti) atau tautan kedaluwarsa |
| `approved` | akhir shift berjalan (jam shift mengikuti aturan RS, mis. 07–14, 14–21, 21–07 WIB), supaya petugas yang serah terima masih melihatnya |
| `rerun_requested` | petugas lab memasukkan hasil pemeriksaan ulang (order kembali ke tahap isi) |
| `expired` | petugas lab mencatat tindak lanjut (telepon dokter atau kirim ulang) |

### Hak akses kirim ulang WhatsApp (keputusan 2026-12-21)

`POST /validation-requests/:id/resend-wa` hanya untuk **Analis dan Koordinator**. Admin dan Dokter PK hanya membaca
status dan riwayat (`GET .../validation-requests`, `GET .../wa-logs`). Frontend menyembunyikan tombolnya untuk peran
lain, tetapi backend tetap wajib menolak (403) bila dipanggil peran lain.

### Status WA per kasus di daftar nilai kritis

**USULAN FRONTEND**: `CriticalCase.wa_status` (`WaStatus | null`, boleh tidak dikirim) = status WhatsApp permintaan
validasi dokter untuk hasil itu, atau `null` bila belum dikirim. Halaman Nilai kritis hanya menampilkannya sebagai
badge (hanya baca) di kolom "Validasi dokter".

### Validasi lewat balasan WhatsApp (tahap 4, menggantikan approve/request-rerun)

Dokter melihat hasil di `/validasi/:token`, lalu membalas pesan WhatsApp ke nomor LIS. Backend membaca balasan itu.
Frontend tidak memanggil endpoint apa pun untuk memutuskan; ia hanya membaca hasilnya lewat `decision`,
`doctor_reply`, `notes`, `wa_status`, `last_reply_summary`, dan `wa-logs`.

**1. Webhook gateway WhatsApp.** Endpoint penerima pesan masuk dari gateway (nama dan autentikasi diserahkan
backend: tanda tangan/secret gateway, hanya dari IP gateway). Menyimpan setiap pesan masuk apa adanya sebelum
diproses, idempoten berdasarkan id pesan WA (gateway bisa mengirim ulang).

**2. Parser perintah.** Huruf besar/kecil dan spasi berlebih diabaikan.

| Teks | Perintah | Syarat |
|---|---|---|
| `SETUJU <kode> [catatan]` | `approve` | catatan opsional |
| `ULANG <kode> <alasan>` | `rerun` | alasan **wajib**; tanpa alasan = `unrecognized` |
| `CATATAN <kode> <teks>` | `note` | teks wajib |
| `TERIMA <kode>` | `ack` | – |
| lainnya | `unrecognized` | – |

Kode diambil dari teks. Bila tidak ada kode di teks dan pesan itu **balasan (reply/quote) atas pesan notifikasi**,
kode diambil dari pesan yang dibalas (id pesan keluar → permintaan).

**3. Validasi sebelum menerapkan.** Semua harus benar:
- nomor pengirim = nomor dokter tujuan permintaan itu (dokter jaga, atau dokter cadangan setelah kirim ulang/eskalasi);
- kode ada, milik permintaan yang masih aktif (belum kedaluwarsa, tidak dibatalkan);
- untuk `approve`/`rerun`: permintaan masih `pending`.

Bila gagal: **status tidak berubah**, pesan dicatat sebagai balasan tak cocok (`matched: false` dengan `reason`) di
`wa-logs`. Untuk `unrecognized` dari dokter tujuan, `wa_status` menjadi `reply_unrecognized` dan
`last_reply_summary` diisi (supaya lab menelepon dokter); dari nomor lain, tidak ada yang berubah selain log.

**4. Menerapkan perintah (satu jalur data).**

| Perintah | Layanan yang sudah ada | Hasil |
|---|---|---|
| `approve` | `services/hasil.validasi(db, ids, user)` untuk semua hasil berstatus `VERIFIKASI` di permintaan itu | `validated_by` = pengguna LIS milik dokter, jadi pemisahan tugas (`_pemisahan_tugas`) dan cek QC (`qc.cek_sebelum_validasi`) tetap berlaku. Catatan disimpan ke `notes`. Audit `VALIDASI_HASIL` dengan keterangan `via: "whatsapp"`. `decision` = approved. |
| `rerun` | `services/hasil.kembalikan(db, hasil_id, alasan, user)` per hasil | `alasan` dari balasan. Order kembali ke tahap isi; `decision` = rerun_requested sampai lab memasukkan hasil ulang. |
| `note` | – | Tambah ke `notes`; `decision` tidak berubah; `wa_status` = `acknowledged` bila belum diputuskan. |
| `ack` | – | `wa_status` = `acknowledged`; `decision` tidak berubah. |

Bila `hasil.validasi` menolak (QC belum lulus, pemisahan tugas), `decision` tetap `pending`, balasan dicatat dengan
`reason`, dan dokter mendapat balasan otomatis yang menjelaskan alasannya (mis. "A7K2 belum bisa disetujui: QC
belum lulus. Laboratorium akan menghubungi Anda."). Lab perlu melihatnya juga; mohon usulkan nilai `wa_status`
atau field untuk keadaan ini bila diperlukan.

**5. Balasan konfirmasi otomatis ke dokter** (tanpa data pasien):

| Keadaan | Contoh balasan |
|---|---|
| SETUJU diterapkan | "Tercatat: A7K2 disetujui pukul 19.42." |
| ULANG diterapkan | "Tercatat: A7K2 diminta ulang pukul 19.42. Alasan: sampel hemolisis." |
| CATATAN | "Catatan untuk A7K2 tercatat pukul 19.42." |
| TERIMA | "Terima kasih, A7K2 tercatat sudah Anda terima. Mohon balas SETUJU atau ULANG setelah meninjau." |
| Tidak dikenali / ULANG tanpa alasan | "Format tidak dikenali. Contoh: SETUJU A7K2 atau ULANG A7K2 <alasan>." |
| Sudah diputuskan (SETUJU/ULANG untuk permintaan yang tidak `pending`) | "A7K2 sudah divalidasi oleh <nama> pukul <jam>." — **backend tidak mengubah apa pun** |
| Kode tidak dikenal / kedaluwarsa | "Kode A7K2 tidak berlaku lagi. Hubungi laboratorium." |

Balasan dari nomor yang bukan dokter tujuan sebaiknya **tidak dibalas** (atau dibalas umum tanpa menyebut kode).

**6. Audit balasan.** Untuk setiap pesan masuk simpan: teks mentah, id pesan WA, nomor pengirim (utuh di server,
tersamar ke frontend), waktu diterima (jam gateway dan jam server), hasil parse (perintah, kode, catatan), hasil
pencocokan (`matched`, `reason`), dan id permintaan bila cocok. Balasan konfirmasi yang dikirim juga dicatat.

**7. Eskalasi berhenti** pada `TERIMA` atau balasan valid pertama dari dokter tujuan (`approve`, `rerun`, `note`):
`escalation_due_at` menjadi `null` dan permintaan tidak dikirim ke dokter cadangan. Balasan tidak dikenali **tidak**
menghentikan eskalasi.

**8. Pemetaan dokter WA ke pengguna LIS.** Nomor WA tujuan, OTP, dan pencocokan pengirim harus terikat ke satu
`User` berperan `DOKTER_PK`. `access_token` membawa `user_id` itu dan hanya berlaku untuk `request_id` yang
ditautkan. Tanpa pemetaan ini `validated_by` tidak bisa diisi dan validasi lewat WA tidak boleh diaktifkan.

**Sudah tersedia (29-12-2026, branch `feature/dokter-no-wa`): kolom `users.no_wa`.**

- Format tersimpan `62xxxxxxxxxx`: angka saja, 10–15 digit, tanpa `+`, spasi, atau strip. Input `08xx`, `+62xx`, dan
  `62xx` dinormalkan backend (`lis/core/telepon.py`); format salah dijawab 422 `NO_WA_TIDAK_VALID`.
- `NULL` = dokter itu tidak bisa dikirimi WhatsApp.
- **Unik, dijamin database**: indeks unik parsial `uq_users_no_wa` (`WHERE no_wa IS NOT NULL`). Satu nomor hanya
  milik satu akun, aktif atau nonaktif; nomor yang sama dalam bentuk lain (`0812…`, `+62 812…`) dibandingkan
  setelah dinormalkan dan dijawab 409 `NO_WA_DIPAKAI` "Nomor ini sudah terdaftar di akun lain.".
- **Hanya akun `DOKTER_PK`**: `no_wa` berisi untuk peran lain ditolak 422 `NO_WA_KHUSUS_DOKTER_PK`. Bila peran
  akun diganti dari Dokter PK, backend mengosongkan nomornya dan mencatatnya di audit (`sebab:
  PERAN_BUKAN_DOKTER_PK`).
- Service WhatsApp **hanya mengirim ke dan menerima balasan dari akun `DOKTER_PK` yang aktif** (`aktif = true`).
  Pencocokan pengirim: nomor pengirim dinormalkan ke `62xx` lalu dicari di `users.no_wa`; karena unik, paling
  banyak satu akun yang cocok. Balasan dari nomor akun nonaktif atau yang tidak terdaftar diabaikan dan dicatat.
- Diisi dan diubah hanya oleh ADMIN lewat `POST /users` dan `PUT /users/{id}` (halaman Pengguna). Perubahan
  tercatat di audit `UBAH_MASTER` dalam bentuk tersamar (`6281•••••789`).
- Dibaca lengkap lewat `GET /users` (ADMIN) dan `GET /auth/saya` (pemilik akun sendiri).

Rincian dan contoh API: `docs/laporan-perubahan/2026-12-29_dokter-no-wa/LAPORAN.md` di root repo.

**9. Opsional: ingat perangkat 12 jam setelah OTP.** Supaya dokter jaga tidak memasukkan OTP untuk setiap tautan
dalam satu shift: setelah OTP benar, server memberi cookie `HttpOnly; Secure; SameSite=Strict` khusus path
`/api/v1/validation-*` yang berlaku 12 jam untuk nomor dokter itu. Frontend saat ini memakai `credentials: 'omit'`
dan perlu diubah bila fitur ini dipilih; mohon dikabari lebih dulu.

**10. Prosedur.** Validasi lewat balasan WhatsApp harus tertuang dalam SPO rumah sakit sebelum produksi. Bila gateway
bukan WhatsApp Business API resmi, nomor LIS bisa diblokir; telepon tetap jalur cadangan dan arahannya sudah ada di
layar lab.

### Server: rewrite `/validasi/*` ke `validasi.html` (tahap 4, konfigurasi Caddy)

Build frontend kini menghasilkan dua entri: `dist/index.html` dan `dist/validasi.html`. `validasi.html` membawa
`<title>` dan Open Graph umum ("Validasi hasil lab", tanpa data pasien) karena pratinjau tautan WhatsApp membaca
HTML tanpa menjalankan JavaScript. Frontend tidak mengubah konfigurasi server; mohon ditambahkan di Caddy oleh
pemilik server, kira-kira:

```caddy
@validasi path /validasi/*
handle @validasi {
	header Cache-Control "no-store"
	header Referrer-Policy "no-referrer"
	header X-Robots-Tag "noindex, nofollow"
	rewrite * /validasi.html
	file_server
}
```

Path lain tetap ke `index.html` seperti sekarang. Tanpa aturan ini `/validasi/<token>` jatuh ke `index.html`:
halaman tetap jalan, tetapi pratinjau WhatsApp memakai judul umum LIS dan tanpa `no-referrer`/`noindex`. Token di
path juga sebaiknya tidak ditulis utuh di log akses Caddy (mis. log path disamarkan untuk `/validasi/*` dan
`/api/v1/validation-links/*`).

**Dipakai di:** `src/api/critical.ts`, `src/api/validation.ts`, `src/api/types.ts`; mock di `src/mocks/` (termasuk
`POST /api/v1/__mock/doctor-reply`, hanya demo); halaman dokter `src/views/ValidasiDokterView.vue`,
`src/features/validation/doctor/`, dan `src/features/validation/balasan.ts`; layar lab
`src/features/validation/lab/` (termasuk `DoctorNotesPanel.vue` di `src/views/HasilOrderView.vue`);
`frontend/validasi.html`.
