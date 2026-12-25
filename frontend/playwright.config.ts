import { defineConfig } from '@playwright/test'

// Uji ujung ke ujung: backend melayani frontend/dist di satu origin, sama seperti produksi.
// Jalankan `npm run build` dulu. Database lis_test dikosongkan dan diisi ulang setiap kali.
//
// PENGECUALIAN PENGAMAN BACKEND: hanya config ini yang SENGAJA memakai backend asli (port 8010, database lis_test).
// Spec-nya (e2e/alur-lengkap.spec.ts) memakai `test` bawaan Playwright, tanpa e2e/pengaman-backend.ts.
// Config lain (kritis-wa, koneksi-alat, dashboard) berjalan tanpa backend; permintaan ke backend menggagalkan test.
const PORT = 8010
const DB = process.env.E2E_DATABASE_URL ?? 'postgresql+asyncpg://lis:devpass@127.0.0.1:5434/lis_test'

export default defineConfig({
  testDir: './e2e',
  // Folder fitur berjalan tanpa backend lewat config masing-masing: `npm run test:e2e` (kritis-wa),
  // `npm run test:e2e:koneksi-alat`, `npm run test:e2e:dashboard`.
  testIgnore: ['kritis-wa/**', 'koneksi-alat/**', 'dashboard/**'],
  timeout: 300_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: process.env.E2E_BROWSER_CHANNEL ?? 'chrome',
    viewport: { width: 1360, height: 860 },
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
  },
  webServer: {
    // Layanan alat ikut dijalankan (di latar, satu grup proses dengan API) supaya jalur alat -> LIS teruji.
    command: `uv run python scripts/siapkan_e2e.py && (uv run python -m lis.cli alat jalankan --host 127.0.0.1 &) && `
      + `uv run uvicorn lis.main:app --host 127.0.0.1 --port ${PORT}`,
    cwd: '../backend',
    url: `http://127.0.0.1:${PORT}/api/v1/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: DB,
      LIS_PASSWORD_AWAL: 'awalan12345',
      FRONTEND_DIST: '../frontend/dist',
      COOKIE_SECURE: 'false',
      SECRET_KEY: 'kunci-e2e',
    },
  },
})
