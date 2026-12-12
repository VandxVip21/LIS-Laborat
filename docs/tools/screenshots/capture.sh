#!/usr/bin/env bash
# Rekam keluaran nyata setiap skenario dokumentasi ke $OUT/*.txt (baris "$ ..." = perintah yang diketik).
# HANYA untuk container uji "lis-mysql-dev" (lihat docs/02-instalasi.md): database "lis" di container itu
# DIHAPUS dan dibuat ulang dari sql/00-02 setiap kali skrip ini jalan. Database lain tidak disentuh.
set -u
REPO=$(cd "$(dirname "$0")/../../.." && pwd)
OUT=${OUT:-${TMPDIR:-/tmp}/lis-docs-capture}
docker inspect lis-mysql-dev >/dev/null 2>&1 || { echo "Container lis-mysql-dev tidak ada. Buat dulu sesuai docs/02-instalasi.md" >&2; exit 1; }
mkdir -p "$OUT"; rm -f "$OUT"/*.txt
cd "$REPO"
export DB_PORT=3307 DB_USER=lis_interface DB_PASS=devpass DB_NAME=lis
SQL() { docker exec -i lis-mysql-dev mysql -ulis_dashboard -pdevdash lis ${SQLFMT:---table} 2>&1 | grep -v 'Using a password'; }

# reset database uji
docker exec lis-mysql-dev mysql -uroot -pdevroot -e 'DROP DATABASE IF EXISTS lis' 2>/dev/null
for f in sql/00_lis_schema.sql sql/01_alat_dan_user_interface.sql sql/02_data_contoh.sql; do docker exec -i lis-mysql-dev mysql -uroot -pdevroot < "$f" 2>/dev/null; done
# 1. Unit test
{ echo '$ node --test --test-reporter=spec test/*.test.js'; node --test --test-reporter=spec test/*.test.js 2>&1; } > "$OUT/01-unit-test.txt"

# 2. Service
LOG="$OUT/service.log"
node src/index.js > "$LOG" 2>&1 &
SVC=$!
for i in $(seq 1 20); do ss -ltn | grep -q ':5200 ' && break; sleep 0.5; done
sleep 0.3
{ echo '$ npm start'; cat "$LOG"; } > "$OUT/02-service-start.txt"

# 3. Simulator ASTM + host query
{ echo '$ node tools/simulator.js --proto astm --port 5100 --barcode 2612110014-01 --query'
  node tools/simulator.js --proto astm --port 5100 --barcode 2612110014-01 --query 2>&1; } > "$OUT/03-sim-astm.txt"
sleep 0.5
# 4. Simulator HL7
{ echo '$ node tools/simulator.js --proto hl7 --port 5200 --barcode 2612110014-02'
  node tools/simulator.js --proto hl7 --port 5200 --barcode 2612110014-02 2>&1; } > "$OUT/04-sim-hl7.txt"
sleep 0.5
# 5. Barcode tidak dikenal
{ echo '$ node tools/simulator.js --proto astm --port 5100 --barcode 9999999999-01'
  node tools/simulator.js --proto astm --port 5100 --barcode 9999999999-01 2>&1; } > "$OUT/05-sim-unknown.txt"
sleep 1
{ echo '$ npm start'; cat "$LOG"; } > "$OUT/06-service-log.txt"

# 7. Isi database
Q7="SELECT o.no_lab, t.kode, t.nama, h.nilai, h.satuan, h.rujukan_teks AS rujukan, h.flag, h.sumber, a.nama AS alat, h.status, h.input_at FROM hasil h JOIN lab_order o ON o.id=h.order_id JOIN lab_test t ON t.id=h.test_id LEFT JOIN alat a ON a.id=h.alat_id ORDER BY t.urutan_cetak;"
{ echo "mysql> $Q7"; echo "$Q7" | SQL; } > "$OUT/07-db-hasil.txt"
Q8="SELECT m.id, a.nama AS alat, m.arah, m.waktu, m.barcode, m.status_parse, m.error_msg FROM instrument_message m JOIN alat a ON a.id=m.alat_id ORDER BY m.id;"
{ echo "mysql> $Q8"; echo "$Q8" | SQL; } > "$OUT/08-db-message.txt"
Q9="SELECT no_lab, prioritas, status, tgl_order FROM lab_order;"
{ echo "mysql> $Q9"; echo "$Q9" | SQL; } >> "$OUT/07-db-hasil.txt"

# 9. Query dashboard: ambil blok per nomor dari docs/sql/dashboard-laporan.sql
dq() { # $1=nomor (mis. D9) $2=file keluaran
  local body
  body=$(awk -v id="-- $1." 'index($0,id)==1{on=1} on&&/^-- D[0-9]/&&index($0,id)!=1{exit} on' docs/sql/dashboard-laporan.sql | grep -v '^SET @qc')
  { echo "$body" | awk '/^-- /{print; next} {exit}'; echo
    { echo "SET @dari=CURDATE(); SET @sampai=CURDATE()+INTERVAL 1 DAY;"; echo "$body"; } | SQL; } > "$2"
}
dq D1  "$OUT/10-d1.txt"
dq D3  "$OUT/11-d3.txt"
dq D5b "$OUT/12-d5b.txt"
SQLFMT=--vertical dq D9  "$OUT/13-d9.txt"
dq D10a "$OUT/14-d10a.txt"
dq D10b "$OUT/15-d10b.txt"
dq D16 "$OUT/16-d16.txt"

kill $SVC; wait $SVC 2>/dev/null
# uji E2E (mengubah data uji, jadi paling akhir)
{ echo '$ RUN_E2E=1 DB_PORT=3307 DB_USER=lis_test DB_PASS=devtest node --test --test-reporter=spec test/*.test.js'
  RUN_E2E=1 DB_USER=lis_test DB_PASS=devtest node --test --test-reporter=spec test/*.test.js 2>&1; } > "$OUT/18-e2e-test.txt"
echo "selesai: $(ls "$OUT" | wc -l) file"
