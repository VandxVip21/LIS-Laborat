import type { Page } from '@playwright/test'
import { baris, bukaAlat, dialog, expect, stubLis, tampilan, test, tombolBaris } from './lis'

/**
 * prefers-reduced-motion: titik bergerak, denyut server, dan putaran ikon langkah berhenti, tetapi langkah tetap
 * berganti; sorotan baris yang baru tersambung muncul tanpa transisi. Pembanding tanpa reduce membuktikan
 * animasinya memang ada.
 */
test.beforeEach(async ({ context }) => { await stubLis(context, 'ADMIN') })

/** Nama animasi CSS yang sedang berjalan; akhiran hash scoped Vue (mis. ke-kanan-51a53c6d) dibuang. */
const animasiBerjalan = (page: Page) => page.evaluate(() =>
  document.getAnimations().filter((a) => a.playState === 'running')
    .map((a) => ((a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? 'lain').replace(/-[0-9a-f]{8}$/, '')))

test.describe('dengan reduce', () => {
  test.use({ reducedMotion: 'reduce' })

  test('pop-up berjalan tanpa animasi, langkah tetap berganti; sorotan baris tanpa transisi', async ({ page }) => {
    await bukaAlat(page, 'alat_ok')
    await tombolBaris(page, 'Hubungkan', 'Kimia 01').click()
    await tampilan(page, 'berjalan')
    await page.waitForTimeout(500)
    expect(await animasiBerjalan(page)).toEqual([])
    const titik = dialog(page).locator('.titik').first()
    await expect(titik).toBeVisible() // titik tetap tampil (diam), tidak disembunyikan
    expect(await titik.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
    // Langkah tetap berganti walau tanpa animasi.
    await expect(dialog(page).locator('.langkah li').nth(1)).toHaveClass(/s-selesai/)
    expect(await animasiBerjalan(page)).toEqual([])
    await tampilan(page, 'berhasil')
    await dialog(page).getByRole('button', { name: 'Selesai' }).click()
    await expect(dialog(page)).toBeHidden()

    const b = baris(page, 'Kimia 01')
    await expect(b).toHaveClass(/disorot/)
    await expect(b.getByText('Baru terhubung')).toBeVisible()
    const transisi = await b.locator('th').evaluate((el) => getComputedStyle(el).transitionProperty)
    expect(transisi).toBe('none')
    await page.waitForTimeout(500)
    expect(await animasiBerjalan(page)).toEqual([])
  })
})

test.describe('tanpa reduce (pembanding)', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('titik bergerak dan server berdenyut selama tes berjalan', async ({ page }) => {
    await bukaAlat(page, 'alat_lambat')
    await tombolBaris(page, 'Hubungkan', 'Kimia 01').click()
    await tampilan(page, 'berjalan')
    const nama = await animasiBerjalan(page)
    expect(nama).toEqual(expect.arrayContaining(['ke-kanan', 'ke-kiri', 'denyut']))
    expect(await baris(page, 'Kimia 01').locator('th').evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('background-color')
  })
})
