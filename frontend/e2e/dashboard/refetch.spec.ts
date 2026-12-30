import type { Page } from '@playwright/test'
import { bukaDashboard, catatApi, ENDPOINT_DASHBOARD, expect, stubLis, test } from './lis'

/**
 * Pembaruan otomatis: tiap 60 detik selama tab terlihat; berhenti saat tab tersembunyi; langsung dimuat saat tab
 * kembali. Waktu dimajukan dengan jam palsu Playwright (clock.fastForward), tanpa menunggu jeda nyata.
 * Tab tersembunyi ditiru lewat document.visibilityState + event visibilitychange (yang didengar vue-query).
 */
async function aturTab(page: Page, terlihat: boolean) {
  await page.evaluate((t) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (t ? 'visible' : 'hidden') })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => !t })
    // Seperti event asli: dikirim ke document dan bubble sampai window (tempat vue-query mendengarkannya).
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  }, terlihat)
}
const jumlahDashboard = (api: ReturnType<typeof catatApi>) => api.daftar.filter((p) => ENDPOINT_DASHBOARD.includes(p)).length

test.beforeEach(async ({ page, context }) => {
  await stubLis(context, 'ANALIS')
  await page.clock.install()
})

test('tab terlihat: dimuat ulang tiap 60 detik (kontrol)', async ({ page }) => {
  const api = catatApi(page)
  await bukaDashboard(page, 'dashboard_ramai')
  await expect.poll(() => api.jumlah('/alat/status')).toBeGreaterThan(0)
  await page.waitForTimeout(500)
  const awal = api.jumlah('/laporan/dashboard')
  await page.clock.fastForward(61_000)
  await expect.poll(() => api.jumlah('/laporan/dashboard')).toBe(awal + 1)
})

test('tab tersembunyi: tidak ada permintaan dashboard; tab kembali: langsung dimuat', async ({ page }) => {
  const api = catatApi(page)
  await bukaDashboard(page, 'dashboard_ramai')
  await expect.poll(() => api.jumlah('/alat/status')).toBeGreaterThan(0)
  await page.waitForTimeout(500)

  await aturTab(page, false)
  const sebelum = jumlahDashboard(api)
  await page.clock.fastForward('03:00')
  await page.waitForTimeout(1500)
  expect(jumlahDashboard(api), 'permintaan dashboard selama tab tersembunyi 3 menit').toBe(sebelum)

  const laporanSebelum = api.jumlah('/laporan/dashboard')
  await aturTab(page, true)
  // Tanpa memajukan jam: dimuat ulang karena tab kembali terlihat, bukan karena jadwal 60 detik.
  await expect.poll(() => api.jumlah('/laporan/dashboard'), { timeout: 3_000 }).toBe(laporanSebelum + 1)
  await expect.poll(() => api.jumlah('/alat/status'), { timeout: 3_000 }).toBeGreaterThan(0)
})
