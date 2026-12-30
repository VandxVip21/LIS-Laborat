import { defineConfig, type PlaywrightTestConfig } from '@playwright/test'

/**
 * Test end-to-end Dashboard baru (e2e/dashboard/). Jalankan: `npm run test:e2e:dashboard`.
 * Tidak butuh backend: endpoint dashboard dijawab MSW (mode mock); sesi dan endpoint LIS lain dijawab stub Playwright
 * di e2e/dashboard/lis.ts. Data fiktif. Permintaan yang tetap menuju backend asli (proxy /api ke port 8000, port
 * backend, host lain) dibatalkan dan menggagalkan test: e2e/pengaman-backend.ts, dibuktikan pengaman-backend.spec.ts.
 *
 * Tiga server Vite dinyalakan sendiri oleh Playwright, di port yang tidak dipakai e2e lain (5190–5193):
 * - 5197: mode mock. Flag dashboard dan kritis-wa menyala. Dipakai hampir semua test.
 * - 5198: mode development, flag dashboard menyala, kritis-wa mati (kritis-wa-mati.spec.ts). Server ini tanpa MSW;
 *   permintaan API diteruskan ke halaman mode mock 5197 dengan skenario yang sama (lis.ts, teruskanKeMock).
 * - 5199: mode development tanpa flag apa pun, seperti build biasa (flag-mati.spec.ts). Dashboard dan sidebar
 *   dibandingkan piksel dengan screenshot tanpa fitur ini (docs/screenshots/dashboard/25–26; sebelum audit tata letak
 *   29-12-2026: 23–24).
 *
 * Tiap server diuji di 1440x900 dan 1024x768 (proyek `-1440` dan `-1024`).
 * Browser: Google Chrome yang terpasang (channel "chrome"). Ganti lewat PW_CHANNEL bila perlu.
 */
const MOCK = 'http://localhost:5197'
const KRITIS_WA_MATI = 'http://localhost:5198'
const FLAG_MATI = 'http://localhost:5199'

/** Server Vite e2e tanpa proxy ke backend (vite.config.ts, pengamanE2e). */
const TANPA_BACKEND = { LIS_E2E_TANPA_BACKEND: '1' }
const UKURAN ={ 1440: { width: 1440, height: 900 }, 1024: { width: 1024, height: 768 } } as const
const KHUSUS = /(flag-mati|kritis-wa-mati)\.spec\.ts/

const projects: PlaywrightTestConfig['projects'] = []
for (const lebar of [1440, 1024] as const) {
  const viewport = UKURAN[lebar]
  projects.push(
    { name: `mock-${lebar}`, testIgnore: KHUSUS, use: { baseURL: MOCK, viewport } },
    { name: `kritis-wa-mati-${lebar}`, testMatch: /kritis-wa-mati\.spec\.ts/, use: { baseURL: KRITIS_WA_MATI, viewport } },
    { name: `flag-mati-${lebar}`, testMatch: /(?<!kritis-wa-)flag-mati\.spec\.ts/, use: { baseURL: FLAG_MATI, viewport } },
  )
}

export default defineConfig({
  testDir: './e2e/dashboard',
  timeout: 60_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixels: 0, animations: 'disabled', caret: 'hide' } },
  snapshotPathTemplate: '{testDir}/../../docs/screenshots/dashboard/{arg}{ext}',
  // Snapshot tidak pernah dibuat/ditimpa otomatis: pembandingnya dibuat dari kode lama (lihat flag-mati.spec.ts).
  updateSnapshots: 'none',
  fullyParallel: true,
  workers: 3,
  retries: 0,
  reporter: [['list']],
  outputDir: './test-results/dashboard',
  use: {
    channel: process.env.PW_CHANNEL ?? 'chrome',
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects,
  webServer: [
    {
      command: 'npm run dev:mock -- --port 5197 --strictPort --bypass-lock',
      url: MOCK,
      reuseExistingServer: false,
      timeout: 60_000,
      env: TANPA_BACKEND,
    },
    {
      command: 'npm run dev -- --port 5198 --strictPort --bypass-lock',
      url: KRITIS_WA_MATI,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...TANPA_BACKEND, VITE_FITUR_DASHBOARD_BARU: 'true', VITE_FITUR_KRITIS_WA: 'false', VITE_FITUR_KONEKSI_ALAT: 'false' },
    },
    {
      command: 'npm run dev -- --port 5199 --strictPort --bypass-lock',
      url: FLAG_MATI,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...TANPA_BACKEND, VITE_FITUR_DASHBOARD_BARU: 'false', VITE_FITUR_KRITIS_WA: 'false', VITE_FITUR_KONEKSI_ALAT: 'false' },
    },
  ],
})
