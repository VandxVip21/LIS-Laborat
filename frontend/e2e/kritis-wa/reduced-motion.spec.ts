import type { Page } from '@playwright/test'
import { expect, stubLis, test } from './lis'

/**
 * prefers-reduced-motion: modal nilai kritis tetap muncul, alarm visualnya tetap jelas (garis merah tebal, judul,
 * label KRITIS), tetapi tanpa denyut/kedipan. Pembanding tanpa reduce membuktikan denyutnya memang ada.
 */
test.beforeEach(async ({ context }) => { await stubLis(context, 'ANALIS') })

async function panelBerbunyi(page: Page) {
  await page.goto('/nilai-kritis?scenario=critical')
  const modal = page.getByRole('alertdialog')
  await expect(modal).toBeVisible()
  await expect(modal).toHaveClass(/berbunyi/)
  return modal
}

test.describe('dengan reduce', () => {
  test.use({ reducedMotion: 'reduce' })

  test('modal tetap muncul, alarm visual tetap jelas, tanpa kedipan', async ({ page }) => {
    const modal = await panelBerbunyi(page)
    await expect(modal.getByRole('heading', { name: 'Nilai kritis baru' })).toBeVisible()
    await expect(modal.getByText('KRITIS', { exact: true })).toBeVisible()
    await expect(modal.getByRole('button', { name: 'Tangani', exact: true })).toBeVisible()

    const gaya = await modal.evaluate((el) => {
      const s = getComputedStyle(el)
      return { animasi: s.animationName, atas: s.borderTopWidth, sisi: s.borderLeftWidth, warna: s.borderTopColor }
    })
    expect(gaya.animasi).toBe('none')
    expect(gaya.atas).toBe('10px')
    expect(gaya.sisi).toBe('3px')
    expect(gaya.warna).toBe('rgb(201, 51, 52)') // --critical

    // Tidak ada animasi CSS yang berjalan di halaman (denyut, transisi modal).
    await page.waitForTimeout(500)
    const berjalan = await page.evaluate(() =>
      document.getAnimations().filter((a) => a.playState === 'running').map((a) => (a as CSSAnimation).animationName ?? a.constructor.name))
    expect(berjalan).toEqual([])
  })
})

test.describe('tanpa reduce (pembanding)', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('panel berdenyut selama alarm berbunyi', async ({ page }) => {
    const modal = await panelBerbunyi(page)
    const animasi = await modal.evaluate((el) => getComputedStyle(el).animationName)
    expect(animasi).not.toBe('none')
    expect(animasi).toMatch(/denyut/)
  })
})
