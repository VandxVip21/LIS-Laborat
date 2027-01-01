import { defineConfig, type PlaywrightTestConfig } from '@playwright/test'

/**
 * Test end-to-end perbaikan tata letak (e2e/tata-letak/, audit QA 27-12-2026, temuan T-01 sampai T-12).
 * Jalankan: `npx playwright test -c playwright.tata-letak.config.ts`.
 *
 * Tidak butuh backend: endpoint fitur baru dijawab MSW (mode mock), endpoint LIS lama dijawab stub Playwright di
 * e2e/tata-letak/lis.ts dengan data fiktif. Permintaan yang tetap menuju backend asli dibatalkan dan menggagalkan
 * test (e2e/pengaman-backend.ts).
 *
 * Dua server Vite dinyalakan sendiri oleh Playwright, di port yang tidak dipakai e2e lain (5190–5193, 5196–5199):
 * - 5194: mode mock, semua flag fitur baru menyala. Dipakai file `*.spec.ts` biasa.
 * - 5195: mode development tanpa flag apa pun, seperti build biasa. Dipakai file `*.flag-mati.spec.ts`.
 * Tiap server diuji di 1440x900 dan 1024x768 (proyek `-1440` dan `-1024`).
 *
 * Screenshot laporan (foto.spec.ts) hanya dibuat bila FOTO_TATA_LETAK diisi `sebelum` atau `sesudah`, dan
 * FOTO_TAHAP diisi huruf tahapnya (A, B, C, D). Tanpa variabel itu test foto dilewati.
 * Foto "sebelum" dari kode lama: ekstrak folder frontend commit lama (git archive) ke folder lain, tautkan
 * node_modules, lalu jalankan dengan FRONTEND_LAMA=<folder frontend hasil ekstrak>: kedua server dinyalakan dari folder
 * itu, sedangkan spec dan stub tetap dari folder ini.
 * Browser: Google Chrome yang terpasang (channel "chrome"). Ganti lewat PW_CHANNEL bila perlu.
 */
const MOCK = 'http://localhost:5194'
const FLAG_MATI = 'http://localhost:5195'
const TANPA_BACKEND = { LIS_E2E_TANPA_BACKEND: '1' }
const CWD_SERVER = process.env.FRONTEND_LAMA || undefined
const UKURAN = { 1440: { width: 1440, height: 900 }, 1024: { width: 1024, height: 768 } } as const
const KHUSUS_FLAG_MATI = /\.flag-mati\.spec\.ts$/

const projects: PlaywrightTestConfig['projects'] = []
for (const lebar of [1440, 1024] as const) {
  const viewport = UKURAN[lebar]
  projects.push(
    { name: `mock-${lebar}`, testIgnore: KHUSUS_FLAG_MATI, use: { baseURL: MOCK, viewport } },
    { name: `flag-mati-${lebar}`, testMatch: KHUSUS_FLAG_MATI, use: { baseURL: FLAG_MATI, viewport } },
  )
}

export default defineConfig({
  testDir: './e2e/tata-letak',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 3,
  retries: 0,
  reporter: [['list']],
  outputDir: './test-results/tata-letak',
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
      command: 'npm run dev:mock -- --port 5194 --strictPort --bypass-lock',
      cwd: CWD_SERVER,
      url: MOCK,
      reuseExistingServer: false,
      timeout: 60_000,
      env: TANPA_BACKEND,
    },
    {
      command: 'npm run dev -- --port 5195 --strictPort --bypass-lock',
      cwd: CWD_SERVER,
      url: FLAG_MATI,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...TANPA_BACKEND, VITE_FITUR_DASHBOARD_BARU: 'false', VITE_FITUR_KRITIS_WA: 'false', VITE_FITUR_KONEKSI_ALAT: 'false' },
    },
  ],
})
