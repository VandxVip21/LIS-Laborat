#!/usr/bin/env bash
# Perbarui LIS di server dari GitHub (memakai deploy key read-only server). Jalankan sebagai user lis.
# Berhenti di langkah pertama yang gagal; backup diambil sebelum migrasi.
set -euo pipefail
cd /opt/lis

git fetch --tags origin
git checkout "${1:-main}"
git pull --ff-only

/opt/lis/deploy/backup.sh

cd backend
uv sync --frozen --no-dev
# Migrasi memakai pemilik tabel (`lis`), bukan lis_app.
DATABASE_URL="${LIS_DATABASE_URL_MIGRASI:?isi LIS_DATABASE_URL_MIGRASI dengan URL user pemilik lis}" uv run python -m lis.cli migrasi
DATABASE_URL="$LIS_DATABASE_URL_MIGRASI" uv run python -m lis.cli cek-audit

cd ../frontend
npm ci
npm run build

sudo systemctl restart lis-api
if systemctl cat lis-alat >/dev/null 2>&1; then sudo systemctl restart lis-alat; fi
echo "Selesai. Jalankan deploy/sql/peran-db.sql sebagai superuser bila migrasi menambah tabel."
