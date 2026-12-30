import { defineConfig } from '@playwright/test'

/**
 * Test end-to-end fitur "Nilai kritis dan validasi online dokter via WhatsApp" (e2e/kritis-wa/).
 * Jalankan: `npm run test:e2e`. Tidak butuh backend: endpoint fitur dijawab MSW (mode mock), endpoint LIS lama
 * (sesi, peringatan, daftar hasil) dijawab stub Playwright di e2e/kritis-wa/lis.ts. Data fiktif. Permintaan yang
 * tetap menuju backend asli dibatalkan dan menggagalkan test (e2e/pengaman-backend.ts).
 *
 * Config ini terpisah dari playwright.config.ts, yang menjalankan e2e full-stack lama (e2e/alur-lengkap.spec.ts,
 * butuh backend dan database lis_test).
 *
 * Dua server Vite dinyalakan sendiri oleh Playwright di port terpisah supaya tidak bentrok dengan dev server biasa:
 * - 5190: mode mock (flag menyala), untuk hampir semua test;
 * - 5191: mode development dengan flag dimatikan eksplisit, untuk flag-mati.spec.ts.
 * `--bypass-lock` perlu karena Vite 8 menolak dua dev server untuk proyek yang sama.
 *
 * Browser: Google Chrome yang terpasang (channel "chrome"). Ganti lewat PW_CHANNEL bila perlu.
 */
const MOCK = 'http://localhost:5190'
const FLAG_MATI = 'http://localhost:5191'

export default defineConfig({
  testDir: './e2e/kritis-wa',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: 3,
  retries: 0,
  reporter: [['list']],
  outputDir: './test-results/kritis-wa',
  use: {
    channel: process.env.PW_CHANNEL ?? 'chrome',
    viewport: { width: 1440, height: 900 },
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'mock', testIgnore: /flag-mati\.spec\.ts/, use: { baseURL: MOCK } },
    { name: 'flag-mati', testMatch: /flag-mati\.spec\.ts/, use: { baseURL: FLAG_MATI } },
  ],
  webServer: [
    {
      command: 'npm run dev:mock -- --port 5190 --strictPort --bypass-lock',
      url: MOCK,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { LIS_E2E_TANPA_BACKEND: '1' },
    },
    {
      command: 'npm run dev -- --port 5191 --strictPort --bypass-lock',
      url: FLAG_MATI,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { LIS_E2E_TANPA_BACKEND: '1', VITE_FITUR_KRITIS_WA: 'false' },
    },
  ],
})
