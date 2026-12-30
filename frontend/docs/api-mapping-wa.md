# Pemetaan endpoint WhatsApp: usulan frontend ↔ backend

Dokumen ini memetakan setiap endpoint yang dipakai frontend untuk fitur nilai kritis dan validasi dokter via
WhatsApp ke endpoint backend yang sebenarnya. Kontrak usulan lengkap ada di [`api-requests.md`](api-requests.md);
tipe di `src/api/types.ts`; klien di `src/api/critical.ts` dan `src/api/validation.ts`.

## Status per 22-12-2026: backend belum ditemukan

Kode backend dibaca (tanpa diubah) untuk mengisi kolom "Backend" di bawah. **Belum ada satu pun endpoint fitur ini**:

- `backend/lis/api/` hanya berisi router `users`, `auth`, `pasien`, `laporan`, `qc`, `spesimen`, `master`, `alat`,
  `cetak`, `order`, `inventory`, `hasil`, `pengaturan`, `verifikasi`, `audit`, `health`. Tidak ada `critical-cases`,
  `validation-requests`, `validation-links`, webhook WhatsApp, atau gateway WA.
- Branch remote yang diperiksa setelah `git fetch`: `origin/main`, `origin/feat/lis-inti`, `origin/feature/kritis-wa`.
  Tidak ada commit WhatsApp di salah satunya.

Yang sudah ada dan akan dipakai backend (satu jalur data): `POST /api/v1/hasil/{id}/lapor-kritis`,
`services/hasil.validasi`, `services/hasil.kembalikan`, setelan `batas_lapor_kritis_menit`.

API WhatsApp akan dikerjakan dan disambungkan oleh rekan backend. Setelah itu kolom "Backend" diisi, frontend
menyesuaikan tipe, klien, dan mock, dan kebutuhan yang sudah dikerjakan dihapus dari `api-requests.md`.

## Tabel pemetaan

Diisi setelah tim backend menyambungkan API WhatsApp. Kontrak di bawah adalah usulan frontend.

Semua path berawalan `/api/v1`. "Mock" = handler MSW yang menjadi contoh hidup kontraknya.

| Usulan frontend | Dipakai di | Mock | Backend | Catatan |
|---|---|---|---|---|
| `GET /critical-cases?date=today` | Alarm, banner, daftar nilai kritis | `src/mocks/critical.ts` | Belum ada | Tampilan atas `hasil` berflag kritis + `NilaiKritisLapor` |
| `POST /critical-cases/:id/acknowledge` | Tombol "Tangani" | `src/mocks/critical.ts` | Belum ada | |
| `POST /critical-cases/:id/report` | Formulir laporan | `src/mocks/critical.ts` | Belum ada (yang ada: `POST /hasil/{id}/lapor-kritis`) | Harus menulis ke tempat yang sama dengan `lapor-kritis` |
| `GET /validation-requests?status=pending` | Panel status WhatsApp di lab | `src/mocks/validation.ts` | Belum ada | |
| `GET /validation-requests?order_id=:id` | Panel "Catatan dokter (WhatsApp)" | `src/mocks/validation.ts` | Belum ada | |
| `GET /validation-requests/:id/wa-logs` | Laci riwayat WhatsApp | `src/mocks/validation.ts` | Belum ada | |
| `POST /validation-requests/:id/resend-wa` | Kirim ulang / ke dokter cadangan | `src/mocks/validation.ts` | Belum ada | 403 untuk selain Analis/Koordinator |
| `GET /validation-links/:token` (+ `otp_required`) | Halaman dokter: status tautan | `src/mocks/validation.ts` | Belum ada | `otp_required` tidak ada = `false` (tahap uji coba) |
| `POST /validation-links/:token/open` | Halaman dokter tanpa OTP | `src/mocks/validation.ts` | Belum ada | Baru 22-12-2026; respons sama dengan `otp/verify`; backend mencatat setiap pembukaan |
| `POST /validation-links/:token/otp` | Halaman dokter, bila `otp_required` true | `src/mocks/validation.ts` | Belum ada | Dipertahankan untuk go-live |
| `POST /validation-links/:token/otp/verify` | Halaman dokter, bila `otp_required` true | `src/mocks/validation.ts` | Belum ada | |
| `GET /validation-requests/:id` (Bearer) | Halaman dokter: hasil + `decision`, `doctor_reply` | `src/mocks/validation.ts` | Belum ada | Selalu 200, polling 10 detik |
| Webhook balasan WhatsApp | Tidak dipanggil frontend | – | Belum ada | Parser `SETUJU`/`ULANG`/`CATATAN`/`TERIMA` |
| `POST /__mock/doctor-reply` | Kotak demo (mode mock saja) | `src/mocks/validation.ts` | Tidak perlu dibuat | Hanya untuk demo |

## Cara memperbarui dokumen ini

1. Untuk setiap baris, isi kolom "Backend" dengan path, method, dan file router backend.
2. Bila bentuk respons berbeda dari usulan, catat perbedaannya di kolom "Catatan", lalu sesuaikan `src/api/types.ts`,
   klien, dan mock (frontend saja).
3. Hapus kebutuhan yang sudah dikerjakan dari `api-requests.md`; sisakan yang belum.
