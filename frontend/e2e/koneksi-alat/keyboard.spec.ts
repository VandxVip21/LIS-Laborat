import type { Page } from '@playwright/test'
import { baris, bukaAlat, dialog, expect, stubLis, tampilan, test } from './lis'

/**
 * Alur keyboard saja (tanpa mouse): Tab ke "Tambah alat" → isi form dengan keyboard → Enter → pop-up → fokus
 * terkunci di pop-up selama dan setelah tes → Selesai dengan Enter → fokus kembali ke "Tambah alat".
 */
test.beforeEach(async ({ context }) => { await stubLis(context, 'ADMIN') })

const fokus = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null
  return {
    id: el?.id ?? '',
    teks: (el?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    label: el?.getAttribute('aria-label') ?? '',
    diPopup: !!el?.closest('.dialog-koneksi'),
    diForm: !!el?.closest('.form-alat'),
  }
})

/** Tekan Tab (atau Shift+Tab) sampai `cocok`, paling banyak `maks` kali. */
async function tabSampai(page: Page, cocok: (f: Awaited<ReturnType<typeof fokus>>) => boolean, maks = 60, tombol = 'Tab') {
  for (let i = 0; i < maks; i++) {
    if (cocok(await fokus(page))) return
    await page.keyboard.press(tombol)
  }
  expect(cocok(await fokus(page)), `fokus tidak sampai setelah ${maks}× ${tombol}: ${JSON.stringify(await fokus(page))}`).toBe(true)
}

test('keyboard saja: Tambah alat sampai pop-up tertutup, fokus terkunci di pop-up lalu kembali ke pemicu', async ({ page }) => {
  await bukaAlat(page, 'alat_ok')
  await page.locator('body').focus()

  // 1. Ke tombol "Tambah alat" dengan Tab, buka dengan Enter.
  await tabSampai(page, (f) => f.teks === 'Tambah alat')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Tambah alat' })).toBeVisible()

  // 2. Isi form dengan keyboard.
  await tabSampai(page, (f) => f.id === 'fa-name', 10)
  await page.keyboard.type('Imunologi 04')
  await page.keyboard.press('Tab')
  expect((await fokus(page)).id).toBe('fa-kategori_id')
  await page.keyboard.type('Imuno')
  await expect(page.locator('#fa-kategori_id')).toHaveValue('3')
  await page.keyboard.press('Tab')
  expect((await fokus(page)).id).toBe('fa-model')
  await page.keyboard.type('Contoh IM-100')
  await tabSampai(page, (f) => /LIS yang menghubungi alat/.test(f.teks), 6)
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: /LIS yang menghubungi alat/ })).toHaveAttribute('aria-pressed', 'true')
  await tabSampai(page, (f) => f.id === 'fa-host', 6)
  await page.keyboard.type('192.168.10.24')
  await page.keyboard.press('Tab')
  expect((await fokus(page)).id).toBe('fa-port')
  await page.keyboard.type('5000')
  // Selama form terbuka fokus tidak keluar dari form.
  expect((await fokus(page)).diForm).toBe(true)
  await page.keyboard.press('Enter') // kirim form

  // 3. Pop-up: fokus terkunci selama tes berjalan (maju dan mundur).
  await expect(page.getByRole('heading', { name: 'Menghubungkan Imunologi 04' })).toBeFocused()
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    expect((await fokus(page)).diPopup, `Tab ke-${i + 1} masih di pop-up`).toBe(true)
  }
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Shift+Tab')
    expect((await fokus(page)).diPopup, `Shift+Tab ke-${i + 1} masih di pop-up`).toBe(true)
  }

  // 4. Hasil difokus; Tab ke Selesai (tetap di pop-up), Enter menutup.
  await tampilan(page, 'berhasil')
  await expect(dialog(page).getByRole('heading', { name: 'Berhasil terkoneksi' })).toBeFocused()
  await tabSampai(page, (f) => { expect(f.diPopup).toBe(true); return f.teks === 'Selesai' }, 8)
  await page.keyboard.press('Enter')

  // 5. Pop-up tertutup, fokus kembali ke pemicu, baris baru disorot.
  await expect(dialog(page)).toBeHidden()
  await expect(page.getByRole('button', { name: 'Tambah alat' })).toBeFocused()
  await expect(baris(page, 'Imunologi 04').getByText('Baru terhubung')).toBeVisible()
})

test('keyboard saja: Hubungkan dari baris, Escape saat berjalan membatalkan, fokus kembali ke tombol baris', async ({ page }) => {
  await bukaAlat(page, 'alat_lambat')
  await page.locator('body').focus()
  await tabSampai(page, (f) => f.teks === 'Hubungkan Kimia 01', 80)
  await page.keyboard.press('Enter')
  await tampilan(page, 'berjalan')
  await expect(dialog(page).getByRole('heading', { name: 'Menghubungkan Kimia 01' })).toBeFocused()
  expect((await fokus(page)).diPopup).toBe(true)
  await page.keyboard.press('Escape')
  await tampilan(page, 'dibatalkan')
  await expect(dialog(page)).toBeHidden()
  await expect(page.getByRole('button', { name: 'Hubungkan Kimia 01', exact: true })).toBeFocused()
})
