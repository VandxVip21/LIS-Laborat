import { defineConfig } from '@playwright/test'

/**
 * Test end-to-end fitur "Koneksi alat" (e2e/koneksi-alat/). Jalankan: `npm run test:e2e:koneksi-alat`.
 * Tidak butuh backend: endpoint alat dijawab MSW (mode mock); sesi, peringatan, kategori, dan profil dijawab stub
 * Playwright di e2e/koneksi-alat/lis.ts. Data fiktif. Permintaan yang tetap menuju backend asli dibatalkan dan
 * menggagalkan test (e2e/pengaman-backend.ts).
 *
 * Dua server Vite dinyalakan sendiri oleh Playwright di port terpisah supaya tidak bentrok dengan dev server biasa
 * maupun e2e kritis-wa (5190/5191):
 * - 5192: mode mock (flag koneksi alat menyala), untuk hampir semua test;
 * - 5193: mode development dengan flag dimatikan eksplisit, untuk flag-mati.spec.ts.
 *
 * flag-mati.spec.ts membandingkan halaman Alat lab dengan screenshot halaman tanpa fitur ini
 * (docs/screenshots/koneksi-alat/31-alat-lab-flag-mati-tata-letak.png; sebelum audit tata letak 29-12-2026:
 * 24-alat-lab-sebelum-fitur.png), lewat snapshotPathTemplate di bawah. Cara membuat ulang screenshot pembanding itu
 * dijelaskan di flag-mati.spec.ts.
 *
 * Browser: Google Chrome yang terpasang (channel "chrome"). Ganti lewat PW_CHANNEL bila perlu.
 */
const MOCK = 'http://localhost:5192'
const FLAG_MATI = 'http://localhost:5193'

export default defineConfig({
  testDir: './e2e/koneksi-alat',
  timeout: 60_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixels: 0, animations: 'disabled', caret: 'hide' } },
  snapshotPathTemplate: '{testDir}/../../docs/screenshots/koneksi-alat/{arg}{ext}',
  // Snapshot tidak pernah dibuat/ditimpa otomatis: pembandingnya dibuat dari kode lama (lihat flag-mati.spec.ts).
  updateSnapshots: 'none',
  fullyParallel: true,
  workers: 3,
  retries: 0,
  reporter: [['list']],
  outputDir: './test-results/koneksi-alat',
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
      command: 'npm run dev:mock -- --port 5192 --strictPort --bypass-lock',
      url: MOCK,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { LIS_E2E_TANPA_BACKEND: '1' },
    },
    {
      command: 'npm run dev -- --port 5193 --strictPort --bypass-lock',
      url: FLAG_MATI,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { LIS_E2E_TANPA_BACKEND: '1', VITE_FITUR_KONEKSI_ALAT: 'false', VITE_FITUR_KRITIS_WA: 'false' },
    },
  ],
})
