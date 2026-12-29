import type { Page } from '@playwright/test'
import { ALAT_LAMA, catatApi, expect, stubLis, test } from './lis'

/**
 * Flag VITE_FITUR_KONEKSI_ALAT mati (server 5193, mode development): halaman Alat lab harus tampil persis seperti
 * SEBELUM fitur ini. Pembandingnya docs/screenshots/koneksi-alat/31-alat-lab-flag-mati-tata-letak.png, dengan data
 * dan jam yang sama.
 *
 * Riwayat pembanding:
 * - 24-alat-lab-sebelum-fitur.png dibuat dari kode commit sebelum fitur ini. Disimpan sebagai arsip, tidak dipakai lagi.
 * - 31 (29-12-2026, fix/tata-letak): audit tata letak T-02 menambah tanda "menu masih bisa digulir" di bawah menu
 *   samping untuk semua pengguna (menu ADMIN di tinggi 900 px masih perlu digulir). Selisihnya terhadap 24 diperiksa
 *   lebih dulu: 19 piksel, hanya tanda itu; halaman Alat lab sendiri sama.
 *
 * Membuat ulang pembanding (hanya bila halaman lama memang berubah), dari kode yang sedang diuji:
 *   REFERENSI_LAMA=http://localhost:5193 npx playwright test -c playwright.koneksi-alat.config.ts -g "pembanding"
 * (5193 = server flag mati yang dinyalakan config ini). Untuk membuat dari kode lama: git archive commit lama ke folder
 * lain, tautkan node_modules, jalankan `VITE_FITUR_KRITIS_WA=false npx vite --port 5196 --strictPort --bypass-lock`
 * di sana, lalu isi REFERENSI_LAMA=http://localhost:5196. Lalu kompres lossless (oxipng). Test perbandingan sendiri
 * tidak pernah menulis screenshot (updateSnapshots: 'none' di config).
 */
const MOCK = 'http://localhost:5192'
const PEMBANDING = '31-alat-lab-flag-mati-tata-letak.png'
const JAM = new Date('2026-12-24T03:05:00Z')

test.describe.configure({ mode: 'serial' })

async function bukaHalamanLama(page: Page, url: string) {
  await page.clock.setFixedTime(JAM)
  await page.goto(url)
  await expect(page.getByRole('heading', { name: 'Alat lab', exact: true })).toBeVisible()
  await expect(page.locator('.kartu-alat article')).toHaveCount(ALAT_LAMA.length)
  await page.evaluate(() => document.fonts.ready)
}

test('pembanding: screenshot halaman lama (dibuat hanya bila REFERENSI_LAMA diisi)', async ({ page, context }, info) => {
  test.skip(!process.env.REFERENSI_LAMA, 'REFERENSI_LAMA tidak diisi: pembanding yang ada dipakai apa adanya')
  await stubLis(context, 'ADMIN', { alatLama: true })
  await bukaHalamanLama(page, `${process.env.REFERENSI_LAMA}/alat`)
  await page.screenshot({ path: info.snapshotPath(PEMBANDING), fullPage: true, animations: 'disabled', caret: 'hide' })
})

test('flag mati: halaman Alat lab sama persis dengan halaman sebelum fitur, tanpa panggilan API fitur', async ({ page, context }) => {
  await stubLis(context, 'ADMIN', { alatLama: true })
  const api = catatApi(page)
  await bukaHalamanLama(page, '/alat')
  await expect(page.getByRole('heading', { name: 'Koneksi alat' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Tambah alat' })).toHaveCount(0)
  await expect(page.locator('.dialog-koneksi')).toHaveCount(0)
  await expect(page).toHaveScreenshot(PEMBANDING, { fullPage: true })
  // Fitur baru tidak memanggil apa pun: tidak ada tes koneksi, kategori, profil, atau master alat.
  const fitur = api.daftar.filter((x) => /connection-tests|master\/kategori|alat\/profil|master\/alat/.test(x.path))
  expect(fitur).toEqual([])
})

test('kontrol: flag menyala (server mock) menampilkan Koneksi alat', async ({ page, context }) => {
  await stubLis(context, 'ADMIN')
  await page.goto(`${MOCK}/alat?scenario=alat_ok`)
  await expect(page.getByRole('heading', { name: 'Koneksi alat' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tambah alat' })).toBeVisible()
  await expect(page.locator('.kartu-alat')).toHaveCount(0)
})
