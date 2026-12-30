import { expect, stubLis, test, type Peran } from './lis'

/**
 * (b) Lab: status WhatsApp Gagal → arahan telepon → Kirim ulang (Analis). Peran lain melihat arahan yang sama,
 * tetapi tombol kirim ulang tidak dirender sama sekali (bukan sekadar dinonaktifkan).
 */
const URL_PANEL = '/hasil?tahap=validasi&scenario=wa_failed'
const ARAHAN = 'WhatsApp gagal terkirim. Hubungi dokter lewat telepon.'

for (const peran of ['ANALIS', 'KOORDINATOR'] as Peran[]) {
  test(`${peran}: gagal kirim, arahan telepon, lalu kirim ulang`, async ({ page, context }) => {
    await stubLis(context, peran)
    await page.goto(URL_PANEL)

    const panel = page.locator('.validasi-wa')
    const gagal = panel.locator('tr[data-id="7010"]')
    await expect(gagal).toHaveClass(/gagal/)
    await expect(gagal.locator('[data-status]')).toHaveAttribute('data-status', 'failed')
    // Gagal kirim selalu paling atas.
    await expect(panel.locator('tbody tr[data-id]').first()).toHaveAttribute('data-id', '7010')
    await expect(panel.locator('tr.gagal.arahan')).toContainText(ARAHAN)

    await panel.getByRole('button', { name: 'Kirim ulang', exact: true }).click()
    await expect(page.getByText('WhatsApp dikirim ulang ke dr. Contoh Jaga, Sp.PK.')).toBeVisible()
    await expect(gagal.locator('[data-status]')).toHaveAttribute('data-status', 'sent')
    await expect(panel.locator('tr.gagal')).toHaveCount(0)

    // Riwayat mencatat siapa yang mengirim ulang.
    await gagal.getByRole('button', { name: 'Riwayat' }).click()
    const laci = page.getByRole('dialog')
    await expect(laci.getByText('Riwayat WhatsApp')).toBeVisible()
    await expect(laci.getByText('Dikirim ulang oleh Analis Contoh')).toBeVisible()
  })
}

test('ANALIS: kirim ke dokter cadangan mengganti dokter tujuan', async ({ page, context }) => {
  await stubLis(context, 'ANALIS')
  await page.goto(URL_PANEL)
  const gagal = page.locator('.validasi-wa tr[data-id="7010"]')
  await page.locator('.validasi-wa').getByRole('button', { name: 'Kirim ke dokter cadangan' }).click()
  await expect(gagal).toContainText('dr. Contoh Cadangan, Sp.PK')
  await expect(gagal.locator('[data-status]')).toHaveAttribute('data-status', 'sent')
})

for (const peran of ['DOKTER_PK', 'ADMIN'] as Peran[]) {
  test(`${peran}: arahan telepon tampil, tombol kirim ulang tidak ada`, async ({ page, context }) => {
    await stubLis(context, peran)
    await page.goto(URL_PANEL)

    const panel = page.locator('.validasi-wa')
    await expect(panel.locator('tr.gagal.arahan')).toContainText(ARAHAN)
    await expect(panel.getByRole('button', { name: 'Kirim ulang', exact: true })).toHaveCount(0)
    await expect(panel.getByRole('button', { name: 'Kirim ke dokter cadangan' })).toHaveCount(0)

    // Di laci riwayat pun tidak ada.
    await panel.locator('tr[data-id="7010"]').getByRole('button', { name: 'Riwayat' }).click()
    const laci = page.getByRole('dialog')
    await expect(laci.getByText(ARAHAN)).toBeVisible()
    await expect(laci.getByText('Gateway tidak merespons (batas waktu 30 detik).')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Kirim ulang', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Kirim ke dokter cadangan' })).toHaveCount(0)
  })
}
