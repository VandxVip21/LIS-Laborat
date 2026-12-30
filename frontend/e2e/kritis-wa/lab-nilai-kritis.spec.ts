import { expect, stubLis, test } from './lis'

/**
 * (a) Lab: nilai kritis masuk → modal + antrean → Tangani → formulir ditolak tanpa read-back → formulir lengkap →
 * simpan → status kasus berpindah.
 * Status kasus di daftar "Nilai kritis hari ini": Baru → Ditangani (setelah "Tangani") → Menunggu validasi dokter
 * (setelah laporan disimpan). Navigasi hanya di dalam aplikasi: muat ulang halaman mengosongkan data mock.
 */
test.beforeEach(async ({ context }) => { await stubLis(context, 'ANALIS') })

const baris = (page: import('@playwright/test').Page, pasien: string) =>
  page.locator('.daftar tbody tr', { hasText: pasien }).locator('.status')

test('nilai kritis masuk sampai laporan tersimpan', async ({ page }) => {
  await page.goto('/nilai-kritis?scenario=multi_critical')

  const modal = page.getByRole('alertdialog')
  await expect(modal).toBeVisible()
  await expect(modal.getByRole('heading', { name: 'Nilai kritis baru' })).toBeVisible()
  await expect(modal).toContainText('3 kasus menunggu. Tangani satu per satu.')
  const antrean = modal.getByRole('navigation', { name: 'Antrean nilai kritis' }).getByRole('button')
  await expect(antrean).toHaveCount(3)
  await expect(antrean.filter({ hasText: 'Baru' })).toHaveCount(3)
  // Yang paling lama keluar ditampilkan lebih dulu.
  await expect(modal.locator('.pasien .nama')).toHaveText('Pasien Contoh 03')
  await expect(baris(page, 'Pasien Contoh 03')).toHaveText('Baru')

  // Tangani ketiganya; tiap klik mengubah satu butir menjadi "Belum dilaporkan".
  for (const sisa of [2, 1, 0]) {
    await modal.getByRole('button', { name: 'Tangani', exact: true }).click()
    await expect(antrean.filter({ hasText: 'Baru' })).toHaveCount(sisa)
  }
  await expect(antrean.filter({ hasText: 'Belum dilaporkan' })).toHaveCount(3)
  await expect(baris(page, 'Pasien Contoh 03')).toHaveText('Ditangani')

  // Formulir laporan untuk kasus tertua.
  await expect(modal.getByRole('heading', { name: 'Catat laporan nilai kritis' })).toBeVisible()
  await expect(modal.locator('.pasien .nama')).toHaveText('Pasien Contoh 03')
  await modal.getByRole('checkbox', { name: 'Lapor DPJP' }).click()
  await modal.getByLabel('Nama penerima laporan').fill('dr. Contoh DPJP')
  await modal.getByLabel('Jabatan').fill('DPJP')

  // Tanpa read-back: ditolak, kasus tetap terbuka.
  await modal.getByRole('button', { name: 'Simpan dan tutup kasus' }).click()
  await expect(modal.getByText('Laporan belum bisa disimpan. Lengkapi isian yang ditandai.')).toBeVisible()
  await expect(modal.getByText('Minta penerima mengulang nilainya, cocokkan, lalu centang.')).toBeVisible()
  await expect(modal.locator('.pasien .nama')).toHaveText('Pasien Contoh 03')
  await expect(baris(page, 'Pasien Contoh 03')).toHaveText('Ditangani')

  // Lengkap: tersimpan, kasus pindah ke "Menunggu validasi dokter", formulir berikutnya terbuka.
  await modal.getByRole('checkbox', { name: 'Penerima sudah mengulang nilai (read-back)' }).click()
  await expect(modal.getByText('Laporan belum bisa disimpan. Lengkapi isian yang ditandai.')).toHaveCount(0)
  await modal.getByRole('button', { name: 'Simpan dan tutup kasus' }).click()
  await expect(page.getByText('Laporan nilai kritis disimpan. Kasus menunggu validasi dokter PK.')).toBeVisible()
  await expect(baris(page, 'Pasien Contoh 03')).toHaveText('Menunggu validasi dokter')
  await expect(modal.locator('.pasien .nama')).toHaveText('Pasien Contoh 04')
  await expect(antrean).toHaveCount(2)
  await expect(baris(page, 'Pasien Contoh 04')).toHaveText('Ditangani')
  await expect(baris(page, 'Pasien Contoh 05')).toHaveText('Ditangani')

  // Tidak ada yang berbunyi lagi: formulir boleh diperkecil, pengingatnya tetap terlihat.
  await modal.getByRole('button', { name: 'Perkecil dan lanjutkan nanti' }).click()
  await expect(modal).toBeHidden()
  const lanjut = page.getByRole('button', { name: /2 laporan nilai kritis belum disimpan/ })
  await expect(lanjut).toBeVisible()
  await lanjut.click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
})

test('modal tidak bisa ditutup dengan Esc selama ada kasus baru', async ({ page }) => {
  await page.goto('/nilai-kritis?scenario=critical')
  const modal = page.getByRole('alertdialog')
  await expect(modal).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.click(5, 5)
  await expect(modal).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Perkecil dan lanjutkan nanti' })).toHaveCount(0)
})
