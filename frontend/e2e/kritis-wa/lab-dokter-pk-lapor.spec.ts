import { expect, stubLis, test } from './lis'

/**
 * Keputusan 21-12-2026: alarm dan modal tetap untuk Analis dan Koordinator. Dokter PK tidak mendapat alarm, tetapi
 * boleh menangani dan mengisi laporan dari halaman Nilai kritis lewat dialog biasa.
 */
test.beforeEach(async ({ context }) => { await stubLis(context, 'DOKTER_PK') })

const status = (page: import('@playwright/test').Page, pasien: string) =>
  page.locator('.daftar tbody tr', { hasText: pasien }).locator('.status')

test('DOKTER_PK: tanpa alarm, menangani dan melapor dari daftar sampai tersimpan', async ({ page }) => {
  await page.goto('/nilai-kritis?scenario=critical')
  await expect(status(page, 'Pasien Contoh 03')).toHaveText('Baru')
  // Tidak ada modal alarm, banner aktivasi suara, atau panel berbunyi.
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByText('Aktifkan suara alarm nilai kritis')).toHaveCount(0)

  await page.getByRole('button', { name: 'Tangani dan lapor' }).click()
  const dialog = page.getByRole('dialog', { name: 'Catat laporan nilai kritis' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Pasien Contoh 03')
  await expect(status(page, 'Pasien Contoh 03')).toHaveText('Ditangani')

  await dialog.getByRole('checkbox', { name: 'Hubungi ruang perawatan' }).click()
  await dialog.getByLabel('Nama penerima laporan').fill('Perawat Contoh')
  await dialog.getByLabel('Jabatan').fill('Perawat penanggung jawab')
  await dialog.getByRole('button', { name: 'Simpan dan tutup kasus' }).click()
  await expect(dialog.getByText('Minta penerima mengulang nilainya, cocokkan, lalu centang.')).toBeVisible()
  await expect(status(page, 'Pasien Contoh 03')).toHaveText('Ditangani')

  await dialog.getByRole('checkbox', { name: 'Penerima sudah mengulang nilai (read-back)' }).click()
  await dialog.getByRole('button', { name: 'Simpan dan tutup kasus' }).click()
  await expect(page.getByText('Laporan nilai kritis disimpan. Kasus menunggu validasi dokter PK.')).toBeVisible()
  await expect(dialog).toBeHidden()
  await expect(status(page, 'Pasien Contoh 03')).toHaveText('Menunggu validasi dokter')
  await expect(page.getByRole('button', { name: 'Tangani dan lapor' })).toHaveCount(0)
})

test('DOKTER_PK: dialog bisa ditutup dengan Esc, kasus tetap Ditangani dan bisa dilanjutkan', async ({ page }) => {
  await page.goto('/nilai-kritis?scenario=critical')
  await page.getByRole('button', { name: 'Tangani dan lapor' }).click()
  const dialog = page.getByRole('dialog', { name: 'Catat laporan nilai kritis' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(status(page, 'Pasien Contoh 03')).toHaveText('Ditangani')
  await page.getByRole('button', { name: 'Isi laporan' }).click()
  await expect(dialog).toBeVisible()
})
