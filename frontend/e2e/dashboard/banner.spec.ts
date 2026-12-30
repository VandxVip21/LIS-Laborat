import { bagian, bukaDashboard, expect, stubLis, test } from './lis'

/**
 * Banner eskalasi global (AppLayout) dan Dashboard: di dashboard banner tersembunyi hanya bila /laporan/dashboard
 * berhasil dimuat (semua isinya sudah punya tempat di dashboard). Di halaman lain banner tetap tampil.
 */
const ISI = ['kritis_terlambat', 'revisi_belum_disampaikan', 'layanan_alat_mati', 'pesan_alat_perlu_tindakan']
const isiBanner = (page: import('@playwright/test').Page) =>
  bagian.banner(page).locator('[data-isi]').evaluateAll((el) => el.map((e) => e.getAttribute('data-isi')))

test.beforeEach(async ({ context }) => { await stubLis(context, 'ANALIS', { lainKosong: true }) })

test('data dashboard berhasil dimuat: banner tersembunyi, tiap isinya punya tempat di dashboard', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_ramai')
  await expect(page.getByText(/terakhir pukul/)).toBeVisible()
  await expect(bagian.banner(page)).toHaveCount(0)
  for (const isi of ISI) await expect(page.locator(`main [data-isi-banner="${isi}"]`)).toHaveCount(1)
})

test('/laporan/dashboard gagal: banner tampil lengkap di dashboard', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_galat')
  await expect(bagian.perlu(page).getByText('Gagal memuat bagian ini.')).toBeVisible({ timeout: 15_000 })
  await expect(bagian.banner(page)).toBeVisible()
  expect(await isiBanner(page)).toEqual(ISI)
})

test('masih memuat: banner tampil (belum ada data dashboard yang menggantikannya)', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_memuat')
  await expect(bagian.banner(page)).toBeVisible()
  expect(await isiBanner(page)).toEqual(ISI)
})

test('halaman lain: banner tampil lengkap, juga setelah berpindah dari dashboard yang sudah dimuat', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_ramai')
  await expect(bagian.banner(page)).toHaveCount(0)
  await page.getByRole('navigation', { name: 'Menu utama' }).getByRole('link', { name: /^Alat lab/ }).click()
  await expect(page).toHaveURL(/\/alat$/)
  await expect(bagian.banner(page)).toBeVisible()
  expect(await isiBanner(page)).toEqual(ISI)
  await page.goto('/qc?scenario=dashboard_ramai')
  await expect(bagian.banner(page)).toBeVisible()
  expect(await isiBanner(page)).toEqual(ISI)
})
