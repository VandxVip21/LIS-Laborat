import type { Page } from '@playwright/test'
import { bagian, bukaDashboard, expect, teruskanKeMock, test, type Peran, type Skenario } from './lis'

/**
 * Server 5198: flag dashboard menyala, flag kritis-wa MATI (mode development, tanpa MSW). Data API diteruskan dari
 * halaman mode mock dengan skenario yang sama. Tujuan "Laporkan" mengikuti jalur lama (halaman Hasil), dan lencana
 * kritis terlambat tetap di menu Hasil (keputusan 1 dan 5).
 */
let sumber: { tutup: () => Promise<void> } | null = null
test.afterEach(async () => { await sumber?.tutup(); sumber = null })

async function buka(page: Page, browser: import('@playwright/test').Browser, peran: Peran, skenario: Skenario) {
  sumber = await teruskanKeMock(browser, page.context(), peran, skenario)
  await bukaDashboard(page, skenario)
  await expect(page.getByText(/terakhir pukul/)).toBeVisible()
}
const jalur = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search }

test('tanpa rincian kritis: "Laporkan sekarang" membuka Hasil tahap isi', async ({ page, browser }) => {
  await buka(page, browser, 'ANALIS', 'dashboard_ramai')
  await bagian.perlu(page).getByRole('link', { name: 'Laporkan sekarang' }).click()
  await expect.poll(() => jalur(page)).toBe('/hasil?tahap=isi')
})

test('satu kasus dengan rincian: "Laporkan sekarang" membuka order kasus itu', async ({ page, browser }) => {
  await buka(page, browser, 'ANALIS', 'dashboard_ramai_rinci')
  await bagian.perlu(page).getByRole('link', { name: 'Laporkan sekarang' }).click()
  await expect.poll(() => jalur(page)).toBe('/hasil/order/9001')
})

test('ADMIN: "Lihat" membuka Hasil tahap isi', async ({ page, browser }) => {
  await buka(page, browser, 'ADMIN', 'dashboard_ramai')
  await bagian.perlu(page).getByRole('link', { name: 'Lihat', exact: true }).click()
  await expect.poll(() => jalur(page)).toBe('/hasil?tahap=isi')
})

test('lencana: kritis terlambat tetap di menu Hasil, menu Nilai kritis tidak ada, pemberitahuan suara tidak ada', async ({ page, browser }) => {
  await buka(page, browser, 'ANALIS', 'dashboard_ramai')
  const menu = page.getByRole('navigation', { name: 'Menu utama' })
  await expect(menu.getByRole('link', { name: /^Nilai kritis/ })).toHaveCount(0)
  const lencanaHasil = menu.getByRole('link', { name: /^Hasil/ }).locator('.lencana')
  await expect(lencanaHasil).toHaveClass(/kritis/)
  await expect(lencanaHasil).toHaveAttribute('title', '1 nilai kritis terlambat, 1 koreksi belum disampaikan')
  await expect(page.getByText('Aktifkan suara alarm nilai kritis')).toHaveCount(0)
})
