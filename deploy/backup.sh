#!/usr/bin/env bash
# Backup harian database LIS (temuan audit T4).
# - pg_dump format custom, dienkripsi GPG bila LIS_BACKUP_GPG_PENERIMA diisi (disarankan)
# - checksum SHA-256 dan hash terakhir rantai audit_log dicatat di log backup
# - rotasi: simpan LIS_BACKUP_HARI berkas harian (bawaan 14) + berkas tanggal 1 tiap bulan selamanya
# - salin ke lokasi kedua bila LIS_BACKUP_SALIN_KE diisi (mis. user@nas:/backup/lis/ atau /mnt/nas/lis/)
# Koneksi memakai variabel libpq standar: PGHOST PGPORT PGUSER PGDATABASE, password lewat ~/.pgpass.
set -euo pipefail

DIR="${LIS_BACKUP_DIR:-/var/backups/lis}"
HARI="${LIS_BACKUP_HARI:-14}"
DB="${PGDATABASE:-lis}"
LOG="$DIR/backup.log"
STAMP="$(date +%Y%m%d-%H%M%S)"
BERKAS="$DIR/lis-$STAMP.dump"

mkdir -p "$DIR"
chmod 700 "$DIR"
umask 077

catat() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

pg_dump --format=custom --compress=6 --no-owner --dbname="$DB" --file="$BERKAS"

# Hash terakhir rantai audit_log: bandingkan dengan backup berikutnya / catat di buku log fisik.
HASH_AUDIT="$(psql --dbname="$DB" -Atc "SELECT coalesce(max(urutan)::text,'0') || ':' || coalesce((SELECT hash FROM audit_log ORDER BY urutan DESC LIMIT 1),'-') FROM audit_log")"

if [[ -n "${LIS_BACKUP_GPG_PENERIMA:-}" ]]; then
  gpg --batch --yes --trust-model always --recipient "$LIS_BACKUP_GPG_PENERIMA" --output "$BERKAS.gpg" --encrypt "$BERKAS"
  shred -u "$BERKAS" 2>/dev/null || rm -f "$BERKAS"
  BERKAS="$BERKAS.gpg"
else
  catat "PERINGATAN: backup tidak dienkripsi (LIS_BACKUP_GPG_PENERIMA kosong). Data pasien wajib dilindungi."
fi

SHA="$(sha256sum "$BERKAS" | cut -d' ' -f1)"
echo "$SHA  $(basename "$BERKAS")" > "$BERKAS.sha256"
catat "OK $(basename "$BERKAS") $(du -h "$BERKAS" | cut -f1) sha256=$SHA audit=$HASH_AUDIT"

# Rotasi: hapus berkas harian lebih tua dari $HARI hari, kecuali backup tanggal 1 (arsip bulanan).
find "$DIR" -maxdepth 1 -name 'lis-*.dump*' -mtime +"$HARI" ! -name 'lis-??????01-*' -print -delete | while read -r f; do catat "hapus $f"; done

if [[ -n "${LIS_BACKUP_SALIN_KE:-}" ]]; then
  rsync -a "$BERKAS" "$BERKAS.sha256" "$LOG" "$LIS_BACKUP_SALIN_KE" && catat "disalin ke $LIS_BACKUP_SALIN_KE" \
    || { catat "GAGAL menyalin ke $LIS_BACKUP_SALIN_KE"; exit 1; }
fi
