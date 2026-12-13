# 9. Memasang aplikasi web LIS di server produksi

Dokumen ini untuk tim TI rumah sakit yang memasang aplikasi web LIS (dokumen 8) di server sungguhan. Semua berkas yang disebut ada di folder [`deploy/`](../deploy/). Contohnya memakai Ubuntu/Debian dengan systemd, aplikasi di `/opt/lis`, dan user sistem `lis`.

Urutannya: siapkan server dan database → ambil kode → isi `.env` → migrasi dan pisahkan peran database → jalankan API → pasang HTTPS → aktifkan backup dan uji restore → buat akun pertama.

## 1. Kebutuhan server

| Komponen | Versi | Catatan |
|---|---|---|
| Linux dengan systemd | Ubuntu 24.04 / Debian 12 | Satu server cukup untuk satu lab |
| PostgreSQL | 17 | Boleh di server yang sama atau server database terpisah |
| Python | 3.12+ lewat [uv](https://docs.astral.sh/uv/) | `uv` memasang Python yang tepat sendiri |
| Node.js | 20.19+ atau 22.12+ | Hanya untuk membangun frontend |
| Caddy atau nginx | terbaru | HTTPS di depan API |
| GnuPG, rsync | bawaan distro | Untuk backup terenkripsi dan salinan kedua |

Aktifkan enkripsi disk (LUKS) di partisi database dan backup. Kolom NIK dan No. HP di database tidak dienkripsi per kolom: perlindungannya adalah enkripsi disk, hak akses, penyamaran di layar, dan log akses.

## 2. Ambil kode dengan deploy key server

Server memakai deploy key **sendiri** yang hanya bisa membaca (read-only), terpisah dari kunci developer yang boleh push.

```bash
sudo useradd --system --create-home --home-dir /opt/lis --shell /bin/bash lis
sudo -iu lis
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_lis -C "lis-server-$(hostname)" -N ""
cat ~/.ssh/id_ed25519_lis.pub
```

Tambahkan kunci publik itu di GitHub: repo → Settings → Deploy keys → Add deploy key, **jangan** centang "Allow write access". Lalu:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-lis
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_lis
    IdentitiesOnly yes
EOF
cd /opt/lis
git init -b main && git remote add origin git@github-lis:VandxVip21/LIS-Laborat.git
git fetch origin && git checkout main      # /opt/lis sudah berisi .ssh, jadi tidak bisa `git clone` langsung
```

Semua perintah di bawah menganggap repo ada di `/opt/lis`.

## 3. Database dan pemisahan peran

Buat database dengan pemilik `lis`. Migrasi berjalan dengan user ini.

```bash
sudo -u postgres createuser --pwprompt lis
sudo -u postgres createdb --owner lis lis
```

Aplikasi sehari-hari **tidak** memakai user `lis`, tetapi `lis_app`. User ini tidak memiliki tabel, jadi tidak bisa mematikan trigger yang melindungi audit log, dan tidak punya hak UPDATE/DELETE/TRUNCATE pada `audit_log`. Buat setelah migrasi pertama (langkah 5).

## 4. Isi `.env`

```bash
cp /opt/lis/deploy/env.contoh /opt/lis/backend/.env
chmod 600 /opt/lis/backend/.env
python3 -c 'import secrets; print(secrets.token_urlsafe(48))'   # nilai SECRET_KEY
```

| Variabel | Isi |
|---|---|
| `DATABASE_URL` | `postgresql+asyncpg://lis_app:PASSWORD@127.0.0.1:5432/lis` |
| `SECRET_KEY` | String acak minimal 32 karakter |
| `COOKIE_SECURE` | `true` |
| `FRONTEND_DIST` | `/opt/lis/frontend/dist` |
| `TZ_TAMPILAN` | `Asia/Jakarta` |

Dengan `COOKIE_SECURE=true`, server **menolak start** bila `SECRET_KEY` masih bawaan atau kurang dari 32 karakter, atau `DATABASE_URL` masih memakai password pengembangan `devpass`.

## 5. Migrasi, build, dan peran `lis_app`

```bash
cd /opt/lis/backend
uv sync --frozen --no-dev
DATABASE_URL=postgresql+asyncpg://lis:PASSWORD_LIS@127.0.0.1:5432/lis uv run python -m lis.cli migrasi
DATABASE_URL=postgresql+asyncpg://lis:PASSWORD_LIS@127.0.0.1:5432/lis uv run python -m lis.cli seed

cd /opt/lis/frontend && npm ci && npm run build

sudo -u postgres psql -d lis -v app_password="'PASSWORD_LIS_APP'" -f /opt/lis/deploy/sql/peran-db.sql
```

Jalankan `peran-db.sql` lagi **setiap kali** migrasi menambah tabel, agar `lis_app` mendapat hak pada tabel baru dan pencabutan hak pada `audit_log` tetap berlaku.

Periksa bahwa perlindungannya bekerja:

```bash
psql "postgresql://lis_app:PASSWORD_LIS_APP@127.0.0.1/lis" -c "DELETE FROM audit_log WHERE urutan = 1"
# ERROR:  permission denied for table audit_log
```

## 6. Menjalankan API dan layanan alat dengan systemd

```bash
sudo cp /opt/lis/deploy/systemd/lis-api.service /opt/lis/deploy/systemd/lis-alat.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lis-api lis-alat
journalctl -u lis-api -u lis-alat -f
```

API hanya mendengar di `127.0.0.1:8000`. `--proxy-headers --forwarded-allow-ips=127.0.0.1` di unit membuat IP yang tercatat di audit log adalah IP PC pengguna, bukan IP reverse proxy.

`lis-alat` menerima hasil dari analyzer (ASTM/HL7) lewat port yang diatur per alat di **Master data → Alat**, port serial, atau folder. Buka port alat di firewall hanya untuk IP alat. Cara menyambungkan alat dan menguji sebelum dipakai: [dokumen 11](11-interfacing-alat.md).

## 7. HTTPS

Pilih salah satu:

- **Caddy** ([`deploy/caddy/Caddyfile`](../deploy/caddy/Caddyfile)): sertifikat otomatis. Untuk nama host intranet tanpa sertifikat publik, `tls internal` membuat CA lokal; pasang sertifikat root Caddy di setiap PC lab agar browser tidak memperingatkan.
- **nginx** ([`deploy/nginx/lis.conf`](../deploy/nginx/lis.conf)): pakai sertifikat yang diterbitkan TI rumah sakit.

Keduanya mengalihkan HTTP ke HTTPS dan memasang header keamanan (HSTS, `nosniff`, `X-Frame-Options: DENY`). Tutup port 8000 dan 5432 dari jaringan dengan firewall; hanya 443 (dan 80 untuk pengalihan) yang terbuka, ditambah port alat yang hanya boleh dari IP alat.

Kode QR di cetakan hasil memakai alamat yang dibuka pengguna saat mencetak. Pastikan petugas membuka LIS lewat nama host resmi (`https://lis.rumahsakit.local`), bukan alamat IP, supaya QR bisa dipindai dari perangkat lain di jaringan RS.

## 8. Backup dan uji restore

| Jadwal | Unit | Isi |
|---|---|---|
| Tiap hari 01:30 | `lis-backup.timer` | [`backup.sh`](../deploy/backup.sh): `pg_dump`, enkripsi GPG, checksum SHA-256, hash terakhir rantai audit, rotasi, salinan ke mesin lain |
| Tiap hari 00:15 | `lis-inventory-harian.timer` | `lis inventory harian`: tandai batch dan vial yang lewat ED/masa stabil sebagai KADALUARSA, catat ke audit_log, cetak ringkasan stok menipis, ED dekat, pemakaian tertunda, dan log suhu yang belum diisi (lihat `journalctl -u lis-inventory-harian`) |
| Tanggal 1 tiap bulan 03:00 | `lis-uji-restore.timer` | [`uji-restore.sh`](../deploy/uji-restore.sh): pulihkan backup terbaru ke database sementara, periksa jumlah baris dan rantai hash audit, catat LULUS/GAGAL |

```bash
sudo mkdir -p /etc/lis /var/backups/lis && sudo chown lis: /var/backups/lis
sudo cp /opt/lis/deploy/systemd/backup.env.contoh /etc/lis/backup.env && sudo chmod 600 /etc/lis/backup.env
sudo cp /opt/lis/deploy/systemd/lis-backup.* /opt/lis/deploy/systemd/lis-uji-restore.* /opt/lis/deploy/systemd/lis-inventory-harian.* /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lis-backup.timer lis-uji-restore.timer lis-inventory-harian.timer
sudo systemctl start lis-backup.service && tail /var/backups/lis/backup.log   # coba sekali sekarang
```

Password database untuk backup ada di `~lis/.pgpass` (chmod 600), bukan di berkas env.

**Kunci GPG.** Server hanya menyimpan kunci **publik** penerima. Kunci privat disimpan di luar server, misalnya di USB terenkripsi di brankas kepala lab, dengan salinan kedua di tempat lain. Tanpa kunci privat, backup tidak bisa dipulihkan. Uji restore bulanan butuh kunci privat; jalankan dari mesin yang memegangnya, atau impor kunci sementara saat uji lalu hapus lagi.

**Target pemulihan** (ubah sesuai kebijakan RS):

| Ukuran | Target | Cara mencapainya |
|---|---|---|
| RPO (data yang boleh hilang) | ≤ 24 jam | Backup harian. Untuk RPO lebih kecil, tambahkan WAL archiving PostgreSQL (`archive_command`) ke lokasi kedua |
| RTO (lama aplikasi boleh mati) | ≤ 4 jam | Server cadangan yang sudah terpasang aplikasi, backup ada di NAS, prosedur restore di bawah sudah dilatih |

**Memulihkan setelah server rusak:**

```bash
sha256sum -c lis-YYYYMMDD-HHMMSS.dump.gpg.sha256     # pastikan berkas tidak rusak
gpg --decrypt lis-YYYYMMDD-HHMMSS.dump.gpg > lis.dump
createdb --owner lis lis
pg_restore --no-owner --role=lis --dbname=lis lis.dump
sudo -u postgres psql -d lis -v app_password="'...'" -f deploy/sql/peran-db.sql
uv run python -m lis.cli cek-audit                    # harus "utuh"
```

Bandingkan hash audit yang dicetak `cek-audit` dengan baris terakhir `backup.log` untuk memastikan backup yang dipulihkan adalah yang benar.

## 9. Akun pertama dan pengaturan awal

```bash
cd /opt/lis/backend
uv run python -m lis.cli buat-admin admin "Admin Lab"     # password acak dicetak sekali
```

Saat masuk pertama, admin wajib mengganti password. Setelah itu, di menu **Pengaturan**:

1. Isi kop: nama RS, alamat, telepon, logo, penanggung jawab lab.
2. Periksa bagian **Pengendalian**. Biarkan "Pemisahan tugas" mati (artinya pemisahan berlaku) dan "Wajib QC" menyala.
3. Buat akun petugas di menu **Pengguna**, satu akun per orang. Dokter Sp.PK diberi nomor SIP.
4. Daftarkan bahan kontrol QC di menu **QC harian** untuk setiap pemeriksaan yang punya kontrol.

Sebelum dipakai untuk pasien, jalankan daftar uji penerimaan di [dokumen 10](10-pengendalian-dan-sop.md#daftar-uji-penerimaan-uat).

## 10. Memperbarui ke versi baru

```bash
sudo -iu lis
LIS_DATABASE_URL_MIGRASI=postgresql+asyncpg://lis:PASSWORD_LIS@127.0.0.1:5432/lis /opt/lis/deploy/perbarui.sh v1.2.0
```

[`perbarui.sh`](../deploy/perbarui.sh) mengambil versi yang diminta (bawaan `main`), **mengambil backup dulu**, menjalankan migrasi dengan user pemilik, memeriksa rantai audit, membangun frontend, lalu me-restart `lis-api` dan `lis-alat`. Skrip berhenti di langkah pertama yang gagal. Bila migrasi menambah tabel, jalankan lagi `peran-db.sql`.

Perbarui di luar jam sibuk, dan catat versi, waktu, dan petugasnya di buku log perubahan.

## 11. Pemeriksaan rutin

| Kapan | Apa | Siapa |
|---|---|---|
| Harian | `backup.log` berisi baris `OK` untuk hari ini | TI |
| Harian | Menu **Alat lab**: semua alat aktif tersambung, tidak ada pesan **Perlu tindakan** yang menumpuk | Analis penanggung jawab shift |
| Mingguan | `uv run python -m lis.cli cek-audit` atau panel integritas di menu **Audit log** menyatakan utuh | Admin lab |
| Bulanan | `uji-restore.log` berisi `LULUS` | TI, dilaporkan ke kepala lab |
| Bulanan | Tinjau akun di menu **Pengguna** (lihat [dokumen 10](10-pengendalian-dan-sop.md#tinjauan-akses-berkala)) | Admin lab + kepala lab |
| Tiap rilis | Pembaruan keamanan OS, PostgreSQL, dan `npm audit` / `uv` dependensi | TI |
