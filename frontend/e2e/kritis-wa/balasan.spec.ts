import { expect, HP, sampaiHasil, simulasikan, stubLis, test, type Peran } from './lis'
import type { Page } from '@playwright/test'

/**
 * (e) Balasan tidak dikenali dan balasan dari nomor lain tidak mengubah status keputusan, baik di halaman dokter
 * maupun di layar lab.
 */
const statusDokter = (page: Page) => page.locator('#judul-status')
/** Tunggu sampai simulasi selesai dan halaman sempat memperbarui status (mock membalas dalam ±350 ms). */
async function tungguSimulasi(page: Page, opsi: string) {
  await expect(page.locator('details.demo-mock')).toContainText(`Balasan "${opsi}" disimulasikan.`)
  await page.waitForTimeout(1500)
}

test.describe('halaman dokter', () => {
  test.use(HP)
  test.beforeEach(async ({ context }) => { await stubLis(context, null) })

  test('balasan tidak dikenali: diminta kirim ulang, keputusan tetap terbuka', async ({ page }) => {
    await sampaiHasil(page, 'waiting_reply')
    await simulasikan(page, 'Tidak dikenali')
    await expect(statusDokter(page)).toHaveText('Balasan tidak dikenali, silakan kirim ulang sesuai format')
    await expect(page.locator('.status')).toContainText('Oke, nanti saya lihat')
    await expect(page.getByRole('link', { name: 'Setujui lewat WhatsApp' })).toBeVisible()
    await expect(page.getByText('Keputusan Anda sudah tercatat.')).toHaveCount(0)

    // Balasan yang benar sesudahnya tetap diterima.
    await simulasikan(page, 'SETUJU')
    await expect(statusDokter(page)).toHaveText(/^Disetujui pukul/)
  })

  test('balasan dari nomor lain diabaikan', async ({ page }) => {
    await sampaiHasil(page, 'waiting_reply')
    await simulasikan(page, 'Dari nomor lain')
    await tungguSimulasi(page, 'Dari nomor lain')
    await expect(statusDokter(page)).toHaveText('Menunggu balasan Anda')
    await expect(page.getByRole('link', { name: 'Setujui lewat WhatsApp' })).toBeVisible()
  })

  test('skenario reply_wrong_number: SETUJU dari nomor lain tidak menyetujui', async ({ page }) => {
    await sampaiHasil(page, 'reply_wrong_number')
    await expect(statusDokter(page)).toHaveText('Menunggu balasan Anda')
  })
})

test.describe('layar lab', () => {
  const peran: Peran = 'ANALIS'
  test.beforeEach(async ({ context }) => { await stubLis(context, peran) })
  const baris = (page: Page) => page.locator('.validasi-wa tr[data-id="7001"]')

  test('balasan tidak dikenali: arahan menghubungi dokter, status tidak disetujui', async ({ page }) => {
    await page.goto('/hasil?tahap=validasi&scenario=reply_unrecognized')
    await expect(baris(page)).toHaveClass(/tidak-dikenali/)
    await expect(baris(page).locator('[data-status]')).toHaveAttribute('data-status', 'reply_unrecognized')
    await expect(baris(page).locator('[data-kolom="balasan"]')).toContainText('Tidak dikenali')
    await expect(page.locator('.validasi-wa tr.tidak-dikenali.arahan'))
      .toContainText('Hubungi dokter untuk mengirim ulang sesuai format.')
    await expect(page.locator('.validasi-wa tr.tidak-dikenali.arahan')).toContainText('Oke, nanti saya lihat')
  })

  test('balasan dari nomor lain: status dan kolom balasan tetap, riwayat mencatat diabaikan', async ({ page }) => {
    await page.goto('/hasil?tahap=validasi&scenario=reply_wrong_number')
    await expect(baris(page).locator('[data-status]')).toHaveAttribute('data-status', 'read')
    await expect(baris(page).locator('[data-kolom="balasan"]')).toHaveText('Belum membalas')

    await baris(page).getByRole('button', { name: 'Riwayat' }).click()
    const masuk = page.getByRole('dialog').locator('li[data-arah="masuk"]')
    await expect(masuk).toHaveCount(1)
    await expect(masuk).toContainText('0857-****-1234')
    await expect(masuk).toContainText('Balasan dari nomor tidak dikenal – diabaikan')
  })

  test('simulasi di layar lab: tidak dikenali dan nomor lain tidak menyetujui', async ({ page }) => {
    await page.goto('/hasil?tahap=validasi&scenario=waiting_reply')
    await expect(baris(page).locator('[data-status]')).toHaveAttribute('data-status', 'read')

    await simulasikan(page, 'Dari nomor lain')
    await tungguSimulasi(page, 'Dari nomor lain')
    await expect(baris(page).locator('[data-status]')).toHaveAttribute('data-status', 'read')
    await expect(baris(page).locator('[data-kolom="balasan"]')).toHaveText('Belum membalas')

    await simulasikan(page, 'Tidak dikenali')
    await expect(baris(page).locator('[data-status]')).toHaveAttribute('data-status', 'reply_unrecognized')
    await expect(baris(page).locator('[data-status]')).not.toHaveAttribute('data-status', 'approved')
  })
})
