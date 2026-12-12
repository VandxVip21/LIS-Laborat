# 4. Protokol

| Protokol | File | Dukungan |
|---|---|---|
| ASTM E1381 / CLSI LIS1-A (lapisan link) | `src/astm/link.js` | Terima dan kirim: ENQ/ACK, frame, checksum, ETB/ETX, EOT |
| ASTM E1394 / CLSI LIS2-A2 (record) | `src/astm/records.js` | Parse H, P, O, R, Q, L. Buat balasan host query |
| ASTM tanpa framing (alat langsung kirim `H\|...`) | `src/astm/link.js` | Terdeteksi otomatis |
| HL7 v2.x lewat MLLP | `src/hl7/hl7.js` | Terima ORU^R01, balas ACK |

## ASTM: lapisan link (E1381)

### Menerima dari alat

```
Alat                      LIS
 ENQ  ───────────────▶
      ◀─────────────── ACK
 STX 1 H|...  CR ETX cs CR LF ──▶
      ◀─────────────── ACK      (NAK bila checksum salah → alat kirim ulang)
 STX 2 P|...  ...      ──▶
      ◀─────────────── ACK
 ...
 EOT  ───────────────▶          (pesan lengkap diproses)
```

- Checksum: jumlah byte dari nomor frame sampai ETX/ETB, modulo 256, dalam 2 digit heksadesimal.
- Frame yang dikirim ulang dengan nomor frame sama di-ACK tetapi isinya tidak digandakan.
- Frame lebih dari 1100 byte atau tanpa ETX/ETB dijawab NAK.
- Bila alat berhenti mengirim di tengah pesan selama 30 detik, penerimaan direset dan muncul peringatan di log.
- **Mode mentah:** bila byte pertama dari alat adalah `H` (bukan ENQ), service menganggap alat mengirim record tanpa framing. Pesan dianggap selesai saat baris terakhirnya record `L|`. Balasan host query untuk alat seperti ini juga dikirim tanpa framing.

### Mengirim ke alat (balasan host query)

LIS mengirim ENQ dan menunggu ACK. Record dipecah menjadi frame berukuran maksimal 240 karakter: setiap record mulai di frame baru, record panjang disambung dengan ETB, dan frame terakhir ditutup ETX. Setiap frame dicoba paling banyak 6 kali. Batas tunggu balasan alat 15 detik. Bila alat juga mengirim ENQ di saat yang sama (kontensi), pengiriman dibatalkan dan dicatat di log.

## ASTM: record (E1394)

| Record | Yang diambil |
|---|---|
| `H` | Pemisah field/komponen/repeat/escape (dari karakter ke-2 s.d. ke-5), nama pengirim |
| `P` | ID pasien, nama, tanggal lahir, jenis kelamin (hanya informasi, pencarian order memakai barcode) |
| `O` | **Barcode**: komponen terpanjang dari field 3 (Specimen ID). Bila kosong, dari field 4 |
| `R` | Kode tes (field 3, komponen ke-4 dan seterusnya; bila kosong, semua komponen), nilai, satuan, rujukan, flag, status, waktu selesai |
| `Q` | Barcode yang ditanyakan (bisa lebih dari satu, dipisah karakter repeat) |
| `L` | Penutup pesan |

Contoh pesan hasil dari simulator (Sysmex XN):

```
H|\^&|||XN-350^00-21^11001^^^^12345678||||||||E1394-97
P|1|||||||F
O|1||^^2612110014-01^B|^^^^WBC\^^^^RBC\^^^^HGB\^^^^HCT\^^^^PLT|||||||N||||||||||||||F
R|1|^^^^WBC^1|3.10|10*3/uL||L||||||20261212075112
R|3|^^^^HGB^1|12.4|g/dL||N||||||20261212075112
L|1|N
```

Untuk `R|1|^^^^WBC^1`, komponen yang dicoba ke mapping adalah `WBC` lalu `1`. Yang pertama cocok dengan `alat_test_map` dipakai.

### Host query

Alat dua arah mengirim record `Q` saat membaca barcode tabung, mis. `Q|1|^^2612110014-01^B||^^^ALL||||||||O`. LIS menjawab:

```
H|\^&|||LIS^1.0|||||||P|1394-97|20261212075112
P|1|045821|||Siti Aminah||19720315|F
O|1|2612110014-01||^^^HGB\^^^WBC\^^^HCT\^^^PLT|R||||||N||||||||||||||O
L|1|N
```

- Daftar tes diambil dari parameter yang dipesan di order (panel dibuka), yang punya mapping di alat itu, dan yang hasilnya masih `KOSONG` atau `DRAFT`. Parameter yang sudah diverifikasi tidak diminta ulang.
- Kode ditulis dengan pola `ASTM_TEST_FORMAT` (default `^^^{code}`). Sysmex umumnya memakai `^^^^{code}^1`.
- Bila barcode tidak ditemukan, order batal, atau `alat.bidirectional=0`, record O dikirim tanpa tes dengan Report Type `Y` (tidak ada informasi).
- Balasan juga dicatat di `instrument_message` dengan arah `OUT`.

Balasan host query yang sebenarnya, diterima simulator:

![Balasan host query ASTM dari LIS](images/simulator-astm-query.png)

## HL7 v2.x lewat MLLP

Pesan dibungkus `VT` (0x0B) … `FS` (0x1C) `CR` (0x0D).

| Segmen | Yang diambil |
|---|---|
| `MSH` | Pemisah, tipe pesan, Message Control ID (untuk ACK), versi, aplikasi & fasilitas pengirim |
| `PID` | ID pasien, nama, tanggal lahir, jenis kelamin (informasi saja) |
| `OBR` | **Barcode**: OBR-3 (Filler Order Number), bila kosong OBR-2 |
| `SPM` | Barcode dari SPM-2, bila OBR tidak memuatnya |
| `OBX` | Kode tes (OBX-3, semua komponen dicoba ke mapping), nilai (OBX-5), satuan, rujukan, flag (OBX-8), status, waktu |

OBX bertipe `ED` (gambar/histogram) diabaikan.

ACK yang dikirim balik:

| Kode | Kapan |
|---|---|
| `AA` | Pesan diproses, termasuk bila sebagian parameter dilewati atau barcode tidak dikenal (detailnya di `instrument_message`) |
| `AE` | Pesan bisa dibaca tetapi gagal disimpan ke database |
| `AR` | Pesan tidak bisa dibaca (mis. tanpa segmen MSH) |

## Batasan versi ini

- Host query HL7 (QRY^Q02 / DSR^Q03, dipakai sebagian alat kimia Mindray) belum didukung.
- Pengiriman worklist ke alat tanpa diminta (download order) belum ada. Yang ada hanya membalas query dari alat.
- Hasil berupa gambar/histogram diabaikan.
- Data pasien dari alat (record P / segmen PID) tidak dicocokkan dengan data pasien LIS. Order dikenali dari barcode saja.
