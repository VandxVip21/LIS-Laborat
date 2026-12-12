# 1. Gambaran umum & arsitektur

## Fungsi

Alat laboratorium (hematologi, kimia klinik, urinalisa, dan lain-lain) mengirim hasil pemeriksaan lewat kabel LAN atau serial. Service ini:

1. menerima pesan dari alat dalam protokol ASTM atau HL7,
2. mencocokkan barcode tabung dengan order di LIS,
3. menerjemahkan kode parameter alat ke kode tes LIS,
4. menghitung flag (normal, rendah, tinggi, kritis), lalu
5. menyimpan hasilnya sebagai **DRAFT** di tabel `hasil` untuk diverifikasi analis.

Untuk alat dua arah, service juga menjawab pertanyaan alat "tes apa yang harus diperiksa untuk barcode ini?" (host query), sehingga analis tidak perlu memasukkan order di alat secara manual.

## Komponen

```mermaid
flowchart LR
  subgraph Alat
    A1[Hematologi<br/>ASTM via TCP]
    A2[Kimia klinik<br/>HL7 via TCP]
    A3[Urinalisa<br/>ASTM via serial]
    A4[Alat lain<br/>file di folder]
  end
  subgraph Service lis-interface
    T[transport.js<br/>TCP server / client,<br/>serial, folder]
    P1[astm/link.js<br/>astm/records.js]
    P2[hl7/hl7.js]
    C[connector.js]
    L[services/labService.js<br/>services/flag.js]
  end
  DB[(Database lis<br/>MySQL / MariaDB)]
  W[Aplikasi web LIS<br/>di luar repo ini]

  A1 & A2 & A3 & A4 --> T --> C
  C --> P1 & P2
  C --> L --> DB
  W <--> DB
```

| File | Tugas |
|---|---|
| `src/index.js` | Titik masuk. Membaca daftar alat aktif dari tabel `alat`, menjalankan satu connector per alat |
| `src/connector.js` | Menyambungkan satu alat ke transport dan protokolnya, mengatur urutan proses pesan |
| `src/transport.js` | Jalur fisik: `TCP_SERVER`, `TCP_CLIENT` (sambung ulang otomatis tiap 5 detik), `SERIAL`, `FOLDER` |
| `src/astm/link.js` | Lapisan link ASTM E1381: ENQ/ACK, frame, checksum, EOT |
| `src/astm/records.js` | Parser record ASTM E1394 (H, P, O, R, Q, L) dan pembuat balasan host query |
| `src/hl7/hl7.js` | Framing MLLP, parser ORU^R01, pembuat ACK |
| `src/services/labService.js` | Semua akses database: log pesan, cari order, mapping, simpan hasil, daftar tes untuk host query |
| `src/services/flag.js` | Membaca angka dari teks dan menghitung flag |
| `tools/simulator.js` | Alat palsu untuk uji coba tanpa alat fisik |

## Alur satu pesan hasil

```mermaid
sequenceDiagram
  participant Alat
  participant S as Service
  participant DB as Database lis
  Alat->>S: pesan hasil (ASTM / HL7)
  S->>DB: INSERT instrument_message (arah IN, status BARU)
  S->>S: parse pesan
  S->>DB: cari barcode di spesimen.barcode,<br/>lalu lab_order.no_lab / no_order
  S->>DB: baca alat_test_map, parameter yang dipesan,<br/>nilai_rujukan
  S->>DB: INSERT/UPDATE hasil (sumber ALAT, status DRAFT)<br/>+ hasil_riwayat bila nilai berubah
  S->>DB: UPDATE lab_order.status = PROSES
  S->>DB: UPDATE instrument_message.status_parse
  S-->>Alat: ACK (HL7) / ACK per frame (ASTM)
```

Aturan yang dipakai saat menyimpan:

- **Barcode**: dicari dulu di `spesimen.barcode` (mis. `2612110014-01`). Bila tidak ada, bagian sebelum tanda `-` dicoba sebagai `lab_order.no_lab`, lalu sebagai `no_order`.
- **Order batal**: hasil tidak disimpan.
- **Kode belum dimapping**: parameter dilewati dan dicatat di `instrument_message.error_msg`, mis. `RBC: kode alat belum dimapping`.
- **Tidak dipesan**: parameter yang dikirim alat tapi tidak ada di order juga dilewati. Panel (mis. Darah Lengkap) dibuka menjadi parameternya.
- **Angka**: `3,10` dibaca `3.10`; `<0.1` dan `>= 500` tetap disimpan dengan tandanya. Nilai dikali `alat_test_map.faktor`, lalu dibulatkan sesuai `lab_test.desimal`.
- **Flag**: dihitung dari `nilai_rujukan` sesuai jenis kelamin dan umur pasien (dalam hari). Batas kritis (LL/HH) diperiksa lebih dulu. Bila tidak ada rujukan, flag dari alat yang dipakai.
- **Hasil yang sudah diverifikasi/divalidasi tidak pernah ditimpa.** Hasil DRAFT boleh ditimpa oleh run ulang, dan nilai lamanya dicatat di `hasil_riwayat` dengan alasan `Hasil ulang dari alat <nama>`.
- Satu spesimen disimpan dalam satu transaksi database. Bila gagal di tengah, tidak ada parameter yang tersimpan sebagian.

## Siklus status

Urutan normal `lab_order.status`:

```mermaid
stateDiagram-v2
  direction LR
  ORDER --> SAMPLING
  SAMPLING --> DITERIMA
  DITERIMA --> PROSES
  PROSES --> VERIFIKASI
  VERIFIKASI --> VALIDASI
  VALIDASI --> SELESAI
```

Begitu ada parameter yang tersimpan dari alat, service mengubah order berstatus `ORDER`, `SAMPLING`, atau `DITERIMA` menjadi `PROSES`. Order bisa menjadi `BATAL` dari status mana pun lewat aplikasi web.

| Tabel.kolom | Nilai | Diisi oleh |
|---|---|---|
| `hasil.status` | `KOSONG` → `DRAFT` | service ini |
| | `DRAFT` → `VERIFIKASI` → `VALIDASI` | aplikasi web (analis, lalu dokter Sp.PK) |
| `lab_order.status` | `ORDER` / `SAMPLING` / `DITERIMA` → `PROSES` | service ini |
| | status lain | aplikasi web |
| `instrument_message.status_parse` | `BARU` → `OK` / `TIDAK_DIKENAL` / `GAGAL` | service ini |
