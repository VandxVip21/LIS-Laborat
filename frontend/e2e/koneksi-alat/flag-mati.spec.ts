import type { Page } from '@playwright/test'
import { ALAT_LAMA, catatApi, expect, stubLis, test } from './lis'

/**
 * Flag VITE_FITUR_KONEKSI_ALAT mati (server 5193, mode development): halaman Alat lab harus tampil persis seperti
 * SEBELUM fitur ini. Pembandingnya screenshot halaman lama, docs/screenshots/koneksi-alat/24-alat-lab-sebelum-fitur.png,
 * yang dibuat dari kode commit sebelum fitur ini, dengan data dan jam yang sama.
 *
 * Membuat ulang pembanding (hanya bila halaman lama memang berubah):
 *   1. git archive --format=tar -o <tmp>/lama.tar <commit-sebelum-fitur> frontend, ekstrak, tautkan node_modules;
 *   2. di folder hasil ekstrak: VITE_FITUR_KRITIS_WA=false npx vite --port 5196 --strictPort --bypass-lock;
 *   3. REFERENSI_LAMA=http://localhost:5196 npx playwright test -c playwright.koneksi-alat.config.ts -g "pembanding".
 * Test perbandingan sendiri tidak pernah menulis screenshot (updateSnapshots: 'none' di config).
 */
const MOCK = 'http://localhost:5192'
const PEMBANDING = '24-alat-lab-sebelum-fitur.png'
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
