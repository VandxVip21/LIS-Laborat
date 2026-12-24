import { baris, bukaAlat, dialog, expect, stubLis, tampilan, test, tombolBaris } from './lis'

/**
 * Hak akses: ADMIN semua (tambah, ubah, hubungkan/uji); ANALIS hubungkan/uji saja; DOKTER_PK hanya melihat.
 */
test('ADMIN: Tambah alat, Ubah, Hubungkan/Uji koneksi, dan tautan Master data untuk alat folder', async ({ page, context }) => {
  await stubLis(context, 'ADMIN')
  await bukaAlat(page)
  await expect(page.getByRole('button', { name: 'Tambah alat' })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Aksi' })).toBeVisible()
  await expect(tombolBaris(page, 'Hubungkan', 'Kimia 01')).toBeVisible()
  await expect(tombolBaris(page, 'Uji koneksi', 'Imunologi 01')).toBeVisible()
  await expect(tombolBaris(page, 'Ubah', 'Kimia 01')).toBeVisible()
  await expect(baris(page, 'Imunologi 02').getByRole('link', { name: 'atur di Master data' })).toBeVisible()
  await tombolBaris(page, 'Ubah', 'Kimia 01').click()
  await expect(page.getByRole('dialog', { name: 'Ubah Kimia 01' })).toBeVisible()
})

test('ANALIS: Hubungkan/Uji koneksi ada; Tambah, Ubah, dan Ubah pengaturan di hasil gagal tidak ada', async ({ page, context }) => {
  await stubLis(context, 'ANALIS')
  await bukaAlat(page, 'alat_refused')
  await expect(page.getByRole('button', { name: 'Tambah alat' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Ubah / })).toHaveCount(0)
  await expect(tombolBaris(page, 'Uji koneksi', 'Imunologi 01')).toBeVisible()
  await expect(baris(page, 'Imunologi 02')).toContainText('Alat folder')
  await expect(baris(page, 'Imunologi 02').getByRole('link')).toHaveCount(0)
  await tombolBaris(page, 'Hubungkan', 'Kimia 01').click()
  await tampilan(page, 'gagal')
  await expect(dialog(page).getByRole('button', { name: 'Coba lagi' })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Ubah pengaturan' })).toHaveCount(0)
})

test('DOKTER_PK: hanya melihat daftar dan status, tanpa kolom Aksi dan tanpa tombol', async ({ page, context }) => {
  await stubLis(context, 'DOKTER_PK')
  await bukaAlat(page)
  await expect(baris(page, 'Imunologi 01')).toContainText('Terhubung')
  await expect(baris(page, 'Kimia 01')).toContainText('Terputus')
  await expect(page.getByRole('columnheader', { name: 'Aksi' })).toHaveCount(0)
  await expect(page.locator('.daftar-alat').getByRole('button')).toHaveCount(0)
  await expect(page.locator('.daftar-alat').getByRole('link')).toHaveCount(0)
})
