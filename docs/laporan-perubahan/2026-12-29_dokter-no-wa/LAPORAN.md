# Nomor WhatsApp akun Dokter PK (`users.no_wa`)

Tanggal: 29-12-2026 · Branch: `feature/dokter-no-wa`

Commit fitur: `feature/dokter-no-wa`: feat(pengguna): nomor WhatsApp Dokter PK di users.no_wa.
Hash final lihat di PR/riwayat main setelah merge.

## Ringkasan

Akun pengguna berperan Dokter PK sekarang bisa menyimpan nomor HP WhatsApp. Nomor ini dipakai service WhatsApp
(dikerjakan Mas Widi) untuk mengirim pemberitahuan nilai kritis dan permintaan validasi, serta untuk mencocokkan
balasan dokter ke akun LIS-nya.

- Kolom baru `users.no_wa` (migrasi 0013), disimpan dalam satu format: `62xxxxxxxxxx`.
- Satu nomor hanya untuk satu akun. Keunikan ini dijamin oleh database.
- Hanya akun `DOKTER_PK` yang boleh punya nomor. Bila peran akun diganti, nomornya dilepas otomatis.
- Hanya ADMIN yang mengisi dan mengubah nomor (halaman Master data › Pengguna). Nomor lengkap hanya terlihat oleh
  ADMIN dan pemilik akun. Tabel dan jejak audit selalu menampilkan versi tersamar (`6281•••••789`).
- Tabel `dokter` (dokter pengirim) tidak diubah. Modul WhatsApp di backend tidak disentuh.

## Status

| Butir | Status |
|---|---|
| Migrasi 0013 + rollback | Selesai, diuji naik-turun di `lis_test` |
| Backend: normalisasi, validasi, unik, khusus Dokter PK, hak akses, audit tersamar | Selesai, 44 test |
| Frontend: isian di form, galat di bawah kolom, kolom tabel tersamar, peringatan peran diganti | Selesai, 41 test |
| Mock MSW (skenario `pengguna_no_wa`) | Selesai |
| Usulan kritis-wa di `frontend/docs/api-requests.md` | Diperbarui (butir 8, prioritas 1, OTP) |
| Migrasi di database dev | **Belum.** Dijalankan sendiri oleh pemilik repo (perintah di bawah) |
| PR | Siap PR, urutan merge: kritis-wa → koneksi-alat → dashboard-baru → dokter-no-wa → tata-letak |

**Urutan branch.** Branch ini bertumpuk: `main` ← `feature/kritis-wa` ← `feature/koneksi-alat` ←
`feature/dashboard-baru` ← `feature/dokter-no-wa`, dan `fix/tata-letak` bertumpuk di atasnya. PR-nya di-merge
setelah ketiga branch di bawahnya masuk `main`.

## Perubahan backend

| Berkas | Isi |
|---|---|
| `backend/migrations/versions/0013_users_no_wa.py` | Kolom `no_wa` dan indeks unik parsial `uq_users_no_wa` |
| `backend/lis/core/telepon.py` (baru) | `normalkan_no_wa` dan `samarkan_no_wa` |
| `backend/lis/api/users.py` | Aturan nomor di `POST /users` dan `PUT /users/{id}`, audit tersamar |
| `backend/lis/core/errors.py` | Bentrok indeks `uq_users_no_wa` dijawab `NO_WA_DIPAKAI`, bukan `DATA_GANDA` umum |
| `backend/lis/models/sistem.py` | `User.no_wa` dan indeksnya |
| `backend/lis/schemas/master.py`, `schemas/auth.py`, `core/auth.py` | Field `no_wa` di skema pengguna dan `/auth/saya` |
| `backend/tests/test_users_no_wa.py` (baru), `tests/test_auth.py` | Test |

### Migrasi 0013

```python
def upgrade():
    op.add_column("users", sa.Column("no_wa", sa.String(20), nullable=True))
    op.create_index("uq_users_no_wa", "users", ["no_wa"], unique=True,
                    postgresql_where=sa.text("no_wa IS NOT NULL"))

def downgrade():
    op.drop_index("uq_users_no_wa", table_name="users")
    op.drop_column("users", "no_wa")
```

Kolomnya baru dan kosong, jadi pembuatan indeks tidak mungkin gagal karena data ganda dan selesai seketika.
Tidak ada tabel baru, jadi `deploy/sql/peran-db.sql` tidak perlu dijalankan ulang.

**Rollback:** `alembic downgrade 0012` menghapus indeks lalu kolom **beserta isinya**. Nomor yang sudah diisi admin
hilang dan harus diisi ulang, atau dipulihkan dari backup.

### Aturan nomor

1. **Normalisasi.** `0812…`, `+62 812…`, `62812…`, boleh berspasi atau berstrip, disimpan `62812…`. Angka saja,
   10–15 digit. Kosong (`""`, `null`, spasi) disimpan `NULL`.
2. **Format salah → 422 `NO_WA_TIDAK_VALID`** dengan pesan yang menyebut apa yang salah (huruf, bukan nomor
   Indonesia, `620…`, panjang). Contoh pesan: "No. HP WhatsApp harus 10–15 digit dalam format 62 (sekarang 9
   digit). Contoh: 0812xxxxxxxx."
3. **Unik → 409 `NO_WA_DIPAKAI`** "Nomor ini sudah terdaftar di akun lain." Pembandingan dilakukan setelah
   normalisasi, jadi `0812-3456-789` dan `+62 812 3456 789` dianggap nomor yang sama. Pesan tidak menyebut pemilik
   nomor. Menyimpan ulang nomor milik akun itu sendiri tetap boleh.
4. **Khusus `DOKTER_PK` → 422 `NO_WA_KHUSUS_DOKTER_PK`** bila nomor berisi dikirim untuk peran lain. Nomor kosong
   boleh untuk peran apa pun.
5. **Peran diganti dari Dokter PK** (`PUT` dengan `peran` lain): nomor dikosongkan backend walaupun `no_wa` tidak
   dikirim, dan dicatat di audit dengan `sebab: PERAN_BUKAN_DOKTER_PK`.
6. **Hak akses.** Hanya ADMIN yang bisa membaca dan mengubah lewat `/users`. Peran lain mendapat 403, termasuk untuk
   nomornya sendiri. Pemilik akun melihat nomor lengkapnya sendiri di `POST /auth/masuk` dan `GET /auth/saya`.
7. **Audit.** Setiap perubahan nomor dicatat di `audit_log` (`UBAH_MASTER`, tabel `users`) dalam bentuk tersamar.
   `audit_log` tidak bisa diubah atau dihapus, jadi nomor lengkap tidak pernah ditulis ke sana.

### Contoh API (data fiktif)

```http
POST /api/v1/users
{"username": "dr_rina", "nama": "dr. Rina Contoh, Sp.PK", "peran": "DOKTER_PK",
 "password": "Lab-sehat-2026", "no_wa": "0812-3456-789"}

201 {"id": 12, "username": "dr_rina", "nama": "dr. Rina Contoh, Sp.PK", "peran": "DOKTER_PK",
     "no_sip": null, "no_wa": "628123456789", "aktif": true, "wajib_ganti_password": true, ...}
```

```http
PUT /api/v1/users/13            {"no_wa": "+62 812 3456 789"}
409 {"detail": "Nomor ini sudah terdaftar di akun lain.", "kode": "NO_WA_DIPAKAI"}

PUT /api/v1/users/13            {"no_wa": "0812-abc"}
422 {"detail": "No. HP WhatsApp hanya boleh berisi angka (boleh diawali +, dipisah spasi atau strip). Contoh: 0812xxxxxxxx.",
     "kode": "NO_WA_TIDAK_VALID"}

POST /api/v1/users              {"peran": "ANALIS", "no_wa": "081234567890", ...}
422 {"detail": "No. HP WhatsApp hanya untuk akun Dokter PK. Kosongkan isian ini untuk peran lain.",
     "kode": "NO_WA_KHUSUS_DOKTER_PK"}

PUT /api/v1/users/12            {"peran": "KOORDINATOR"}
200 {"id": 12, "peran": "KOORDINATOR", "no_wa": null, ...}
    audit_log.detail = {"entitas": "user", "id": 12,
                        "no_wa": {"lama": "6281•••••789", "baru": null, "sebab": "PERAN_BUKAN_DOKTER_PK"}}

GET /api/v1/auth/saya           (masuk sebagai dr_rina)
200 {"id": 12, "username": "dr_rina", "peran": "DOKTER_PK", "no_wa": "628123456789", ...}
```

## Perubahan frontend

| Berkas | Isi |
|---|---|
| `frontend/src/views/master/UserView.vue` | Isian "No. HP WhatsApp" (hanya bila peran Dokter Sp.PK), kolom "No. WhatsApp" tersamar, galat di bawah kolom, peringatan saat peran diganti |
| `frontend/src/lib/noWa.ts` (baru) | Aturan dan pesan yang sama persis dengan `telepon.py`; penyamaran |
| `frontend/src/mocks/users.ts` (baru), `handlers.ts`, `scenarios.ts` | Mock `/users` pada skenario `pengguna_no_wa` |
| `frontend/src/api/tipe.ts` | `Pengguna.no_wa` |

- Placeholder `0812xxxxxxxx`, `inputmode="tel"`. Format diperiksa saat kolom ditinggalkan dan sebelum disimpan, jadi
  nomor yang salah tidak pernah dikirim. Galat format (422) dan nomor ganda (409) dari server tampil di bawah
  kolom, bukan di bawah form, dengan `aria-invalid` dan `role="alert"`.
- Saat admin mengganti peran akun Dokter PK yang punya nomor, muncul peringatan di bawah isian Peran: "Nomor
  WhatsApp akun ini (6281•••••789) akan dilepas saat disimpan…". Isian nomor disembunyikan dan `no_wa` tidak dikirim.
- Mock hanya aktif pada skenario `pengguna_no_wa`. Pada skenario lain `/users` diteruskan ke backend asli, jadi demo
  biasa tetap memakai akun sungguhan.

## Hasil test

Hasil terakhir: 30-12-2026, di branch ini sesudah bertumpuk di atas `feature/dashboard-baru` yang sudah memuat
`feature/koneksi-alat` terbaru.

| Perintah | Hasil |
|---|---|
| `cd backend && uv run pytest tests/test_users_no_wa.py` | 44 lulus |
| `cd backend && uv run pytest` (seluruh suite, termasuk migrasi naik-turun di `lis_test`) | **394 lulus** |
| `cd frontend && npm run typecheck` | bersih |
| `cd frontend && npm test` | **436 lulus** (38 berkas) |
| `cd frontend && npx playwright test -c playwright.dashboard.config.ts` | 116 lulus, 2 dilewati |

Cakupan test baru:

- Backend:
  - normalisasi (8 bentuk), kosong (3), format salah dengan potongan pesannya (10), penyamaran
  - buat, ubah, biarkan, dan kosongkan nomor
  - format salah tidak mengubah data
  - nomor ganda dalam 3 bentuk (POST dan PUT)
  - simpan ulang nomor sendiri, banyak akun tanpa nomor
  - bentrok yang lolos pemeriksaan awal tetap dijawab `NO_WA_DIPAKAI`
  - peran lain ditolak, peran diganti sambil mengirim nomor ditolak tanpa mengubah apa pun
  - peran diganti melepas nomor dan tercatat di audit
  - 4 peran non-admin ditolak 403, pemilik akun tidak bisa mengubah nomornya sendiri tetapi melihat nomor lengkapnya
  - audit tersamar
  - migrasi 0013 naik dan turun, termasuk indeks
- Frontend:
  - 25 test aturan nomor
  - 7 test mock (termasuk 409 dan peran diganti)
  - 9 test halaman Pengguna (termasuk galat 409 di bawah kolom dan peringatan peran diganti)

Satu test lama disesuaikan: `test_auth.py::test_masuk_berhasil_set_cookie` mencocokkan isi `/auth/saya` persis, dan
isinya sekarang memang bertambah `no_wa`.

## Screenshot

Semua di 1440x900, mode mock tanpa backend, data fiktif.

| Berkas | Isi |
|---|---|
| [01-tabel-pengguna.png](screenshot/01-tabel-pengguna.png) | Tabel: kolom No. WhatsApp tersamar, "—" bila kosong |
| [02-form-dokter-pk.png](screenshot/02-form-dokter-pk.png) | Form Dokter PK: isian dengan nomor lengkap untuk admin, teks bantuan |
| [03-form-galat.png](screenshot/03-form-galat.png) | Format salah: pesan di bawah kolom |
| [04-form-peran-lain.png](screenshot/04-form-peran-lain.png) | Peran Analis: tanpa isian nomor |
| [05-tersimpan.png](screenshot/05-tersimpan.png) | Setelah disimpan: tabel menampilkan nomor baru tersamar |
| [06-form-nomor-dipakai.png](screenshot/06-form-nomor-dipakai.png) | Nomor milik akun lain (bentuk berbeda): 409 di bawah kolom, pemilik tidak disebut |
| [07-form-peran-diganti.png](screenshot/07-form-peran-diganti.png) | Peran Dokter PK diganti: peringatan nomor akan dilepas |
| [08-peran-diganti-tersimpan.png](screenshot/08-peran-diganti-tersimpan.png) | Setelah disimpan: peran Koordinator lab, nomor "—" |

Tidak dikompres: `jpegtran` belum terpasang dan berkasnya PNG (total sekitar 900 KB).

## Keputusan yang diambil sendiri

| Keputusan | Alasan |
|---|---|
| `no_wa` berisi untuk peran selain Dokter PK **ditolak 422**, tidak diabaikan | Kalau diabaikan diam-diam, admin atau klien API mengira nomornya tersimpan padahal tidak. Form tidak pernah mengirimnya, jadi galat ini hanya muncul pada klien API yang keliru. |
| Peran diganti dari Dokter PK → nomor dikosongkan walaupun `no_wa` tidak dikirim | Aturan "hanya Dokter PK punya nomor" berlaku tanpa bergantung pada klien. Audit mencatat `sebab` supaya jelas nomor itu dilepas karena peran, bukan dihapus admin. |
| Keunikan mencakup akun nonaktif | Indeks unik berlaku untuk semua baris. Supaya nomor dokter yang sudah keluar bisa dipakai akun lain, admin mengosongkan dulu nomor di akun lama. Ini mencegah balasan WA tercocok ke akun yang salah bila akun lama diaktifkan lagi. |
| Pemeriksaan awal di aplikasi **dan** indeks database | Pemeriksaan awal memberi galat jelas sebelum ada yang diubah. Indeks menangkap dua admin yang menyimpan bersamaan; handler galat memetakan `uq_users_no_wa` ke `NO_WA_DIPAKAI` yang sama. |
| Nama indeks `uq_users_no_wa` didaftarkan di `errors.py` (`_GANDA_KHUSUS`) | Pola umum: indeks unik lain bisa diberi kode galat sendiri tanpa mengubah handler. |
| Pesan 409 tidak menyebut pemilik | Sesuai permintaan. Admin bisa mencari pemiliknya lewat kolom tersamar di tabel (4 digit depan dan 3 digit belakang). |
| Nomor yang diawali `620` atau `0062` ditolak | Nomor seperti itu tidak akan pernah sampai di WhatsApp. Lebih baik admin diberi tahu saat mengisi. |
| Samaran selalu 5 titik (`6281•••••789`) | Panjang nomor tidak terbaca dari samarannya. |
| Peran non-admin tidak menerima nomor siapa pun dari `/users` (403) | `/users` memang khusus ADMIN. Pemilik akun melihat nomornya sendiri lewat `/auth/saya`. |
| Penyamaran di backend dipakai untuk audit, bukan untuk respons | Respons `/users` hanya untuk ADMIN yang memang berhak melihat nomor lengkap. Tabel frontend menyamarkan sendiri karena layar bisa terlihat orang lain. |
| Peringatan "akan dilepas" di bawah isian Peran | Admin tahu akibatnya sebelum menekan Simpan, tepat di isian yang baru diubahnya. Warnanya memakai `--warning-ink` karena oranye bawaan terlalu pucat untuk teks di atas putih. |
| Mock dibatasi skenario `pengguna_no_wa` | Demo dengan backend asli tidak terganggu. |

## Risiko dan rollback

| Risiko | Pencegahan / jalan keluar |
|---|---|
| **Backend versi ini dijalankan sebelum migrasi 0013: semua query `users` gagal, termasuk login.** | Ikuti urutan deploy di bawah: backup → migrasi → restart. Skrip `deploy/perbarui.sh` sudah berurutan seperti itu. |
| Rollback menghapus nomor yang sudah diisi | Ambil backup sebelum migrasi. Setelah downgrade, nomor diisi ulang atau dipulihkan dari backup. |
| `/auth/saya` dan `/auth/masuk` sekarang memuat `no_wa` | Field tambahan; frontend lama mengabaikannya. Klien lain yang mencocokkan isi persis perlu disesuaikan, seperti `test_auth.py`. |
| Service WA memakai nomor akun nonaktif | Dicegah di sisi service: hanya akun `DOKTER_PK` aktif (lihat bagian berikut). |

**Rollback di server:** hentikan `lis-api`, jalankan downgrade dengan kode versi ini (karena berkas migrasinya ada
di versi ini), lalu pasang kode versi sebelumnya dan nyalakan lagi:

```bash
sudo systemctl stop lis-api
cd /opt/lis/backend
DATABASE_URL="$LIS_DATABASE_URL_MIGRASI" uv run alembic downgrade 0012
cd /opt/lis && git checkout <tag-atau-commit-sebelumnya>
sudo systemctl start lis-api
```

## Untuk Mas Widi

| | |
|---|---|
| Tabel | `users` |
| Kolom | `no_wa` `varchar(20)` NULL |
| Format | `62xxxxxxxxxx`: angka saja, 10–15 digit, tanpa `+`, spasi, strip, atau akhiran gateway (`@c.us`) |
| Unik | Ya, dijamin database: indeks unik parsial `uq_users_no_wa` (`WHERE no_wa IS NOT NULL`). Satu nomor = paling banyak satu akun. |
| Khusus | Akun berperan `DOKTER_PK` **yang aktif** (`users.aktif = true`). Peran lain tidak bisa menyimpan nomor. |
| Kosong (`NULL`) | Akun itu tidak bisa dikirimi WhatsApp. Tampilkan sebagai "tidak bisa dihubungi lewat WA", jangan dikirim ke nomor lain. |
| Endpoint | `GET /api/v1/users` (ADMIN, nomor lengkap); `GET /api/v1/auth/saya` dan `POST /api/v1/auth/masuk` (pemilik akun, nomornya sendiri). Diubah lewat `POST /users` dan `PUT /users/{id}` (ADMIN). |
| Kode galat | 422 `NO_WA_TIDAK_VALID` (format), 409 `NO_WA_DIPAKAI` (sudah dipakai akun lain), 422 `NO_WA_KHUSUS_DOKTER_PK` (peran bukan Dokter PK) |
| Audit | `audit_log` aksi `UBAH_MASTER`, tabel `users`, `detail.no_wa = {lama, baru[, sebab]}` tersamar |

Query yang disarankan untuk service:

```sql
-- daftar tujuan kirim
SELECT u.id, u.nama, u.no_wa
FROM users u JOIN roles r ON r.id = u.role_id
WHERE r.kode = 'DOKTER_PK' AND u.aktif AND u.no_wa IS NOT NULL;

-- mencocokkan pengirim balasan (nomor pengirim sudah dinormalkan ke 62xx)
SELECT u.id
FROM users u JOIN roles r ON r.id = u.role_id
WHERE u.no_wa = :nomor_pengirim AND r.kode = 'DOKTER_PK' AND u.aktif;
```

- Nomor pengirim dari gateway dinormalkan dulu ke `62xx` sebelum dicocokkan. Boleh memakai
  `lis.core.telepon.normalkan_no_wa`, yang melempar `TidakValid` untuk nomor yang bukan nomor Indonesia.
- Balasan dari nomor yang tidak cocok dengan akun Dokter PK aktif diabaikan dan dicatat, tidak diproses.
- Pertanyaan terbuka: apakah akun yang sedang **terkunci** (`terkunci_sampai` di masa depan, karena salah password
  berulang) tetap boleh memvalidasi lewat WA? Usulan frontend: tetap boleh, karena kuncinya untuk login web.

## Langkah deploy ke VPS

**Urutannya wajib: backup database → migrasi → restart backend.** Tanpa migrasi 0013, backend versi ini gagal
membaca tabel `users` dan **semua pengguna tidak bisa login**.

Setelah PR masuk `main`, jalankan sebagai user `lis`:

```bash
/opt/lis/deploy/perbarui.sh main
```

Skrip itu menjalankan urutan berikut. Bila dikerjakan manual, ikuti urutan yang sama dan berhenti bila satu langkah
gagal:

```bash
cd /opt/lis && git fetch --tags origin && git checkout main && git pull --ff-only

# 1. Backup database. Pastikan baris "OK lis-<waktu>.dump…" muncul di /var/backups/lis/backup.log
/opt/lis/deploy/backup.sh

# 2. Migrasi (memakai user pemilik tabel, bukan lis_app)
cd /opt/lis/backend
uv sync --frozen --no-dev
DATABASE_URL="$LIS_DATABASE_URL_MIGRASI" uv run python -m lis.cli migrasi
DATABASE_URL="$LIS_DATABASE_URL_MIGRASI" uv run alembic current     # harus menampilkan 0013 (head)
DATABASE_URL="$LIS_DATABASE_URL_MIGRASI" uv run python -m lis.cli cek-audit

# 3. Bangun frontend, lalu restart backend
cd /opt/lis/frontend && npm ci && npm run build
sudo systemctl restart lis-api
systemctl cat lis-alat >/dev/null 2>&1 && sudo systemctl restart lis-alat
```

Periksa setelahnya: login sebagai admin, buka Master data › Pengguna, kolom "No. WhatsApp" tampil. Tidak ada tabel
baru, jadi `deploy/sql/peran-db.sql` tidak perlu dijalankan.

**Database dev (lokal):**

```bash
cd backend && uv run lis migrasi                 # atau: uv run alembic upgrade head
cd backend && uv run alembic downgrade 0012      # rollback
```
