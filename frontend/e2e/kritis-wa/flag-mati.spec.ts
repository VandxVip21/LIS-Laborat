import { expect, FITUR, stubLis, test } from './lis'
import type { Page } from '@playwright/test'

/**
 * (f) Flag FITUR_KRITIS_WA mati (server 5191, VITE_FITUR_KRITIS_WA=false): halaman Hasil dan layout tidak
 * menampilkan apa pun dari fitur ini, tidak memanggil endpointnya, dan /validasi/:token tidak ada.
 * Setiap pemeriksaan "tidak ada" punya kontrol di server mock (5190, flag menyala) supaya selektornya terbukti
 * menemukan sesuatu bila fiturnya ada.
 */
const MOCK = 'http://localhost:5190'

function catatPanggilanFitur(page: Page) {
  const panggilan: string[] = []
  page.on('request', (r) => { if (FITUR.test(r.url())) panggilan.push(`${r.method()} ${r.url()}`) })
  return panggilan
}

async function periksaHasil(page: Page, adaFitur: boolean) {
  await expect(page.getByRole('heading', { name: 'Hasil', exact: true })).toBeVisible()
  await expect(page.locator('.n-tabs-tab--active')).toHaveText('Perlu validasi')
  const n = adaFitur ? 1 : 0
  await expect(page.locator('.validasi-wa')).toHaveCount(n)
  await expect(page.getByRole('heading', { name: 'Validasi dokter lewat WhatsApp' })).toHaveCount(n)
  await expect(page.getByRole('heading', { name: 'Aktifkan suara alarm nilai kritis' })).toHaveCount(n)
  await expect(page.getByRole('link', { name: 'Nilai kritis', exact: true })).toHaveCount(n)
}

test.describe('flag mati', () => {
  test('halaman Hasil dan layout tanpa fitur, tanpa panggilan API fitur', async ({ page, context }) => {
    await stubLis(context, 'ANALIS')
    const panggilan = catatPanggilanFitur(page)
    await page.goto('/hasil?tahap=validasi')
    await periksaHasil(page, false)
    await expect(page.locator('.alarm-kritis')).toHaveCount(0)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    // Pindah tab dan halaman di dalam aplikasi: tetap tidak ada panggilan.
    await page.locator('.n-tabs-tab', { hasText: 'Perlu diisi' }).click()
    await expect(page.locator('.n-tabs-tab--active')).toHaveText('Perlu diisi')
    await page.waitForTimeout(1000)
    expect(panggilan).toEqual([])
  })

  test('route /nilai-kritis tidak ada: pengguna dialihkan', async ({ page, context }) => {
    await stubLis(context, 'ANALIS')
    await page.goto('/nilai-kritis')
    await expect(page).not.toHaveURL(/\/nilai-kritis/)
    await expect(page.getByRole('heading', { name: 'Nilai kritis hari ini' })).toHaveCount(0)
  })

  test('route /validasi/:token tidak ada (tanpa sesi): ke halaman masuk, tanpa OTP', async ({ page, context }) => {
    await stubLis(context, null)
    const panggilan = catatPanggilanFitur(page)
    await page.goto('/validasi/tautan-contoh')
    await expect(page).toHaveURL(/\/masuk/)
    await expect(page.getByRole('button', { name: 'Kirim kode OTP' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Permintaan validasi hasil laboratorium' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Balas lewat WhatsApp' })).toHaveCount(0)
    await expect(page.locator('[data-mode-uji-coba]')).toHaveCount(0)
    expect(panggilan).toEqual([])
  })

  test('route /validasi/:token tidak ada (dengan sesi): dialihkan ke halaman awal', async ({ page, context }) => {
    await stubLis(context, 'ANALIS')
    await page.goto('/validasi/tautan-contoh')
    await expect(page).not.toHaveURL(/\/validasi\//)
    await expect(page.getByRole('button', { name: 'Kirim kode OTP' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Balas lewat WhatsApp' })).toHaveCount(0)
  })
})

test.describe('kontrol: flag menyala (server mock)', () => {
  test('halaman Hasil menampilkan panel, banner, dan menu fitur', async ({ page, context }) => {
    await stubLis(context, 'ANALIS')
    const panggilan = catatPanggilanFitur(page)
    await page.goto(`${MOCK}/hasil?tahap=validasi`)
    await periksaHasil(page, true)
    await expect.poll(() => panggilan.length).toBeGreaterThan(0)
  })

  test('route /validasi/:token tersedia (tanpa OTP dan dengan OTP)', async ({ page, context }) => {
    await stubLis(context, null)
    await page.goto(`${MOCK}/validasi/tautan-contoh`)
    await expect(page.getByRole('heading', { name: 'Balas lewat WhatsApp' })).toBeVisible()
    await expect(page.locator('[data-mode-uji-coba]')).toBeVisible()
    await page.goto(`${MOCK}/validasi/tautan-contoh?scenario=with_otp`)
    await expect(page.getByRole('button', { name: 'Kirim kode OTP' })).toBeVisible()
  })
})
