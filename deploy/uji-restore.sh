#!/usr/bin/env bash
# Uji restore backup terbaru ke database sementara (temuan audit T4). Jalankan minimal sebulan sekali.
# Lulus bila: restore berhasil, jumlah tabel inti sesuai, dan rantai hash audit_log utuh.
# Hasil dicatat di $LIS_BACKUP_DIR/uji-restore.log sebagai bukti untuk audit.
set -euo pipefail

DIR="${LIS_BACKUP_DIR:-/var/backups/lis}"
UJI="${LIS_UJI_DB:-lis_uji_restore}"
LOG="$DIR/uji-restore.log"
catat() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

TERBARU="$(ls -1t "$DIR"/lis-*.dump "$DIR"/lis-*.dump.gpg 2>/dev/null | head -1 || true)"
[[ -n "$TERBARU" ]] || { catat "GAGAL tidak ada berkas backup di $DIR"; exit 1; }

if [[ -f "$TERBARU.sha256" ]]; then
  (cd "$DIR" && sha256sum --quiet -c "$(basename "$TERBARU").sha256") || { catat "GAGAL checksum $TERBARU"; exit 1; }
fi

SEMENTARA="$(mktemp -d)"
trap 'rm -rf "$SEMENTARA"; dropdb --if-exists "$UJI" >/dev/null 2>&1 || true' EXIT
DUMP="$TERBARU"
if [[ "$TERBARU" == *.gpg ]]; then
  DUMP="$SEMENTARA/restore.dump"
  gpg --batch --quiet --output "$DUMP" --decrypt "$TERBARU"
fi

dropdb --if-exists "$UJI"
createdb "$UJI"
pg_restore --no-owner --exit-on-error --dbname="$UJI" "$DUMP"

hitung() { psql --dbname="$UJI" -Atc "SELECT count(*) FROM $1"; }
RINGKAS="pasien=$(hitung pasien) order=$(hitung lab_order) hasil=$(hitung hasil) audit=$(hitung audit_log)"

# Periksa rantai hash audit_log dengan fungsi yang ikut ter-restore.
RUSAK="$(psql --dbname="$UJI" -Atc "
  WITH r AS (SELECT a.urutan, a.hash, audit_hash_baris(a.hash_sebelum, a) AS hitung,
                    lag(a.hash) OVER (ORDER BY a.urutan) AS prev, a.hash_sebelum,
                    lag(a.urutan) OVER (ORDER BY a.urutan) AS u_prev FROM audit_log a)
  SELECT coalesce(min(urutan)::text, '') FROM r
  WHERE hash <> hitung OR hash_sebelum IS DISTINCT FROM prev OR urutan <> coalesce(u_prev, 0) + 1")"

if [[ -n "$RUSAK" ]]; then
  catat "GAGAL $(basename "$TERBARU") $RINGKAS rantai audit rusak mulai urutan $RUSAK"
  exit 1
fi
catat "LULUS $(basename "$TERBARU") $RINGKAS rantai audit utuh"
