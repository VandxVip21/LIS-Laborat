-- Pemisahan peran database untuk produksi (temuan audit T3).
-- Jalankan sebagai superuser PostgreSQL SETELAH `python -m lis.cli migrasi` dengan user pemilik (lis).
--   psql -U postgres -d lis -v app_password="'ganti-password-kuat'" -f deploy/sql/peran-db.sql
-- Aplikasi (DATABASE_URL) memakai lis_app. Migrasi tetap memakai pemilik `lis`.
-- lis_app bukan pemilik tabel, jadi tidak bisa mematikan trigger pelindung audit_log,
-- dan tidak punya hak UPDATE/DELETE/TRUNCATE pada audit_log.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lis_app') THEN
    CREATE ROLE lis_app LOGIN;
  END IF;
END $$;
ALTER ROLE lis_app PASSWORD :app_password;

GRANT CONNECT ON DATABASE lis TO lis_app;
GRANT USAGE ON SCHEMA public TO lis_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lis_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lis_app;
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM lis_app;
-- Kartu stok inventory: hanya boleh ditambah (koreksi lewat mutasi PENYESUAIAN), lihat docs/12-inventory.md.
REVOKE UPDATE, DELETE, TRUNCATE ON inv_mutasi FROM lis_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON alembic_version FROM lis_app;

-- Tabel yang dibuat migrasi berikutnya otomatis bisa dipakai lis_app.
-- Setelah setiap migrasi baru, jalankan lagi berkas ini agar REVOKE audit_log tetap berlaku.
ALTER DEFAULT PRIVILEGES FOR ROLE lis IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lis_app;
ALTER DEFAULT PRIVILEGES FOR ROLE lis IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO lis_app;
