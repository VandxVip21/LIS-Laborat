import type { Page } from '@playwright/test'
import { baris, bukaAlat, catatApi, dialog, expect, stubLis, tampilan, test, tombolBaris } from './lis'

/**
 * Alur pop-up "Menghubungkan" di browser sungguhan (mode mock): tambah alat sampai terhubung, siap menerima, gagal +
 * Ubah pengaturan, gagal + Coba lagi, Batalkan, Escape = DELETE, 409, dan layanan mati. Setiap test memastikan tidak
 * ada permintaan alat yang lolos dari MSW ke stub (apalagi ke backend asli).
 */
let bocor: string[] = []
test.beforeEach(async ({ context }) => { ({ bocor } = await stubLis(context, 'ADMIN')) })
test.afterEach(() => { expect(bocor, 'endpoint alat yang lolos dari MSW').toEqual([]) })

async function isiFormTcpClient(page: Page, nama: string, ip: string, port: string) {
  const form = page.getByRole('dialog', { name: 'Tambah alat' })
  await expect(form).toBeVisible()
  await form.getByLabel('Nama alat').fill(nama)
  await form.getByLabel('Jenis pemeriksaan').selectOption({ label: 'Imunoserologi' })
  await form.getByLabel('Merk dan model').fill('Contoh IM-100')
  await form.getByRole('button', { name: /LIS sebagai client/ }).click()
  await form.getByLabel('IP alat', { exact: true }).fill(ip)
  await form.getByLabel('Port').fill(port)
  return form
}

test('tambah alat TCP client → Simpan → pop-up → berhasil → baris Terhubung dan disorot', async ({ page }) => {
  const api = catatApi(page)
  await bukaAlat(page, 'alat_ok')
  await page.getByRole('button', { name: 'Tambah alat' }).click()
  const form = await isiFormTcpClient(page, 'Imunologi 03', '192.168.10.23', '5000')
  await form.getByRole('button', { name: 'Simpan' }).click()

  const d = dialog(page)
  await expect(d).toHaveAttribute('role', 'dialog')
  await expect(d).toHaveAttribute('aria-modal', 'true')
  await expect(page.getByRole('heading', { name: 'Menghubungkan Imunologi 03' })).toBeVisible()
  await expect(d.getByText('Biarkan jendela ini terbuka selama proses berjalan.')).toBeVisible()
  await expect(d.locator('.langkah li').nth(0)).toContainText('Menyambungkan koneksi ke 192.168.10.23:5000')
  await expect(d.locator('.langkah li').nth(1)).toHaveClass(/s-selesai/)
  // Keadaan "berjalan" langkah 3 tidak diperiksa di sini: di alat_ok tahap menyimpan hanya 0,9 detik, lebih pendek dari
  // jarak antar-polling (1 detik + jeda mock), jadi bisa terlewat. Diperiksa di test alat_lambat di bawah.
  await tampilan(page, 'berhasil')
  await expect(d.locator('.langkah li')).toHaveClass([/s-selesai/, /s-selesai/, /s-selesai/])
  await expect(d.getByRole('heading', { name: 'Berhasil terkoneksi' })).toBeFocused()
  await expect(d.getByText('Imunologi 03 sudah tersambung ke LIS dan pengaturannya tersimpan.')).toBeVisible()
  await expect(d.locator('.rincian')).toContainText('192.168.10.23:5000')
  await expect(d.locator('.rincian')).toContainText('38 ms')

  await d.getByRole('button', { name: 'Selesai' }).click()
  await expect(d).toBeHidden()
  const b = baris(page, 'Imunologi 03')
  await expect(b).toHaveClass(/disorot/)
  await expect(b).toContainText('Terhubung')
  await expect(b.getByText('Baru terhubung')).toBeVisible()
  await expect(page.locator('[data-kabar-koneksi]')).toHaveText('Imunologi 03 terhubung.')
  await expect(page.getByRole('button', { name: 'Tambah alat' })).toBeFocused()
  // Sorotan hilang sendiri setelah beberapa detik.
  await expect(b).not.toHaveClass(/disorot/, { timeout: 8_000 })
  await expect(b.getByText('Baru terhubung')).toHaveCount(0)
  expect(api.jumlah('POST', '/master/alat')).toBe(1)
  expect(api.jumlah('POST')).toBe(1)
})

test('langkah "Menyimpan pengaturan" tampil sedang berjalan sebelum selesai (alat_lambat)', async ({ page }) => {
  // Tiap tahap di alat_lambat 3 detik, lebih panjang dari jarak antar-polling, jadi tahap menyimpan pasti terbaca.
  await bukaAlat(page, 'alat_lambat')
  await tombolBaris(page, 'Hubungkan', 'Kimia 01').click()
  const langkah = dialog(page).locator('.langkah li')
  await expect(langkah).toHaveClass([/s-selesai/, /s-selesai/, /s-menunggu/])
  await expect(langkah).toHaveClass([/s-selesai/, /s-selesai/, /s-berjalan/])
  await expect(langkah.nth(2)).toContainText('Menyimpan pengaturan')
  await tampilan(page, 'berhasil')
  await expect(langkah).toHaveClass([/s-selesai/, /s-selesai/, /s-selesai/])
})

test('siap menerima (LIS sebagai server): hasil kuning, bukan gagal', async ({ page }) => {
  await bukaAlat(page, 'alat_siap_menerima')
  await tombolBaris(page, 'Uji koneksi', 'Hematologi 01').click()
  await expect(dialog(page).locator('.langkah li').nth(0)).toContainText('Menunggu alat menyambung ke port 5100')
  await tampilan(page, 'siap')
  const d = dialog(page)
  await expect(d).toHaveAttribute('role', 'dialog')
  await expect(d.getByRole('heading', { name: 'Siap menerima data' })).toBeFocused()
  await expect(d.locator('.langkah li').nth(1)).toHaveClass(/s-menunggu/)
  await expect(d.getByRole('button', { name: 'Coba lagi' })).toHaveCount(0)
  await d.getByRole('button', { name: 'Selesai' }).click()
  await expect(baris(page, 'Hematologi 01')).toContainText('Menunggu alat')
})

test('gagal timeout → Ubah pengaturan: form berisi isian terakhir → Simpan → tes baru berjalan', async ({ page }) => {
  const api = catatApi(page)
  await bukaAlat(page, 'alat_timeout')
  await tombolBaris(page, 'Hubungkan', 'Kimia 01').click()
  await tampilan(page, 'gagal')
  const d = dialog(page)
  await expect(d).toHaveAttribute('role', 'alertdialog')
  await expect(d.getByRole('heading', { name: 'Gagal terhubung: alat tidak merespons' })).toBeFocused()
  await expect(d.locator('.penjelasan')).toHaveText(/^Alat tidak menjawab\./)
  await expect(d.locator('.detail-teknis')).toContainText('Detail teknis')
  await expect(d.locator('.detail-teknis')).toContainText('dari 192.168.10.41:5200 dalam 10 detik')
  await d.getByRole('button', { name: 'Ubah pengaturan' }).click()

  const form = page.getByRole('dialog', { name: 'Ubah Kimia 01' })
  await expect(form).toBeVisible()
  await expect(form.getByLabel('IP alat', { exact: true })).toHaveValue('192.168.10.41')
  await expect(form.getByLabel('Port')).toHaveValue('5200')
  await expect(form.getByRole('radio', { name: 'HL7 v2.x' })).toBeChecked()
  await form.getByLabel('Port').fill('5201')
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form).toBeHidden()
  await expect(dialog(page).locator('.langkah li').nth(0)).toContainText('192.168.10.41:5201')
  expect(api.jumlah('PUT', '/master/alat/103')).toBe(1)
  expect(api.jumlah('POST')).toBe(2)
})

test('gagal ditolak → Coba lagi menjalankan tes baru', async ({ page }) => {
  const api = catatApi(page)
  await bukaAlat(page, 'alat_refused')
  await tombolBaris(page, 'Hubungkan', 'Kimia 01').click()
  await tampilan(page, 'gagal')
  await expect(dialog(page).locator('.detail-teknis')).toContainText('ECONNREFUSED')
  await dialog(page).getByRole('button', { name: 'Coba lagi' }).click()
  await tampilan(page, 'berjalan')
  await tampilan(page, 'gagal')
  expect(api.jumlah('POST')).toBe(2)
})

test('Batalkan: DELETE terkirim, tampil Dibatalkan, alat tetap tersimpan dengan status Terputus', async ({ page }) => {
  const api = catatApi(page)
  await bukaAlat(page, 'alat_lambat')
  const pemicu = tombolBaris(page, 'Hubungkan', 'Kimia 01')
  await pemicu.click()
  await tampilan(page, 'berjalan')
  await dialog(page).getByRole('button', { name: 'Batalkan', exact: true }).click()
  await tampilan(page, 'dibatalkan')
  await expect(dialog(page).getByRole('heading', { name: 'Tes dibatalkan' })).toBeFocused()
  expect(api.jumlah('DELETE')).toBe(1)
  // Batalkan tidak menutup pop-up; Tutup yang menutup, dan fokus kembali ke pemicu.
  await page.waitForTimeout(1500)
  await expect(dialog(page)).toBeVisible()
  // X dan tombol footer punya nama berbeda: "Tutup jendela" dan "Tutup" (keduanya menutup pop-up).
  await expect(dialog(page).getByRole('button', { name: 'Tutup jendela', exact: true })).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Tutup', exact: true }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(pemicu).toBeFocused()
  await expect(baris(page, 'Kimia 01')).toContainText('Terputus')
})

test('Escape saat tes berjalan = Batalkan (DELETE), Dibatalkan tampil sebentar, lalu tertutup; fokus kembali', async ({ page }) => {
  const api = catatApi(page)
  await bukaAlat(page, 'alat_lambat')
  const pemicu = tombolBaris(page, 'Hubungkan', 'Kimia 01')
  await pemicu.focus()
  await page.keyboard.press('Enter')
  await tampilan(page, 'berjalan')
  await page.keyboard.press('Escape')
  await tampilan(page, 'dibatalkan')
  expect(api.jumlah('DELETE')).toBe(1)
  await expect(dialog(page)).toBeHidden()
  await expect(pemicu).toBeFocused()
})

test('klik di luar saat tes berjalan tidak menutup dan tidak membatalkan', async ({ page }) => {
  const api = catatApi(page)
  await bukaAlat(page, 'alat_lambat')
  await tombolBaris(page, 'Hubungkan', 'Kimia 01').click()
  await tampilan(page, 'berjalan')
  await page.mouse.click(20, 450)
  await page.waitForTimeout(800)
  await expect(dialog(page)).toHaveAttribute('data-tampilan', 'berjalan')
  expect(api.jumlah('DELETE')).toBe(0)
})

test('409: tes lain sedang berjalan untuk alat ini', async ({ page }) => {
  await bukaAlat(page, 'alat_lambat')
  // Tes pertama dibuat langsung (seperti dari petugas lain); dijawab MSW di halaman ini.
  await page.evaluate(() => fetch('/api/v1/alat/103/connection-tests', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'lis' }, body: '{}',
  }))
  await tombolBaris(page, 'Hubungkan', 'Kimia 01').click()
  await tampilan(page, 'galat')
  const d = dialog(page)
  await expect(d).toHaveAttribute('role', 'dialog')
  await expect(d.getByRole('heading', { name: 'Tes lain sedang berjalan' })).toBeFocused()
  await expect(d.getByText('Tes lain sedang berjalan untuk alat ini. Tunggu sampai selesai.')).toBeVisible()
  await expect(d.getByRole('button', { name: 'Coba lagi' })).toHaveCount(0)
})

test('layanan interfacing mati: diminta menyalakan layanan, tanpa Coba lagi', async ({ page }) => {
  await bukaAlat(page, 'alat_layanan_mati')
  await tombolBaris(page, 'Hubungkan', 'Kimia 01').click()
  await tampilan(page, 'gagal')
  const d = dialog(page)
  await expect(d.getByRole('heading', { name: 'Layanan interfacing tidak berjalan' })).toBeFocused()
  await expect(d.locator('.penjelasan')).toContainText('Admin server perlu menyalakannya')
  await expect(d.getByText(/systemctl start lis-alat/)).toBeVisible()
  await expect(d.getByRole('button', { name: 'Coba lagi' })).toHaveCount(0)
  await expect(d.getByRole('button', { name: 'Ubah pengaturan' })).toHaveCount(0)
  await d.getByRole('button', { name: 'Tutup', exact: true }).click()
  await expect(d).toBeHidden()
})
