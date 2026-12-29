import { ALAT_LAYANAN_MATI, buka, expect, jalur, KALIMAT_RAMAI, PERINGATAN_RAMAI, stubLis, test } from './lis'

/**
 * Tahap A, server tanpa flag fitur baru (seperti build biasa): perbaikan T-01 berlaku juga untuk tampilan lama.
 * Peran ANALIS, keempat butir banner sekaligus; data Alat lab sejalan dengan peringatannya.
 */
test.beforeEach(async ({ context }) => {
  await stubLis(context, 'ANALIS', { peringatan: PERINGATAN_RAMAI, data: { '/alat/status': ALAT_LAYANAN_MATI } })
})

test('T-01: satu baris, kalimat lengkap tetap ada, tanpa komponen fitur nilai kritis', async ({ page }) => {
  await buka(page, '/order', 'Daftar order')
  await expect(page.locator('.alarm-kritis')).toHaveCount(0)
  const atas = await jalur(page).locator(':is(a, button):visible').evaluateAll((el) => el.map((e) => Math.round(e.getBoundingClientRect().top)))
  expect(atas.length).toBeGreaterThan(0)
  expect(new Set(atas).size, `baris notifikasi (top tiap butir: ${atas.join(', ')})`).toBe(1)
  for (const kalimat of Object.values(KALIMAT_RAMAI)) await expect(jalur(page)).toContainText(kalimat)
})

test('T-01: butir kritis mengarah ke Hasil › Perlu diisi dan tidak diulang di sana', async ({ page }) => {
  await buka(page, '/order', 'Daftar order')
  await expect(jalur(page).locator('[data-isi="kritis_terlambat"]')).toHaveAttribute('href', '/hasil?tahap=isi')
  await buka(page, '/hasil?tahap=isi', 'Hasil')
  await expect(jalur(page).locator('[data-isi="kritis_terlambat"]')).toHaveCount(0)
  await expect(jalur(page).locator('[data-isi="revisi_belum_disampaikan"]')).toHaveCount(1)
  await buka(page, '/hasil?tahap=revisi', 'Hasil')
  await expect(jalur(page).locator('[data-isi="revisi_belum_disampaikan"]')).toHaveCount(0)
  await expect(jalur(page).locator('[data-isi="kritis_terlambat"]')).toHaveCount(1)
})

test('T-01: di Alat lab butir layanan dan pesan alat tidak diulang', async ({ page }) => {
  await buka(page, '/alat', 'Alat lab')
  await expect(page.getByText('Layanan interfacing tidak berjalan.')).toBeVisible()
  await expect(page.getByText('Perlu tindakan (4)')).toBeVisible()
  await expect(jalur(page).locator('[data-isi="layanan_alat_mati"]')).toHaveCount(0)
  await expect(jalur(page).locator('[data-isi="pesan_alat_perlu_tindakan"]')).toHaveCount(0)
  await expect(jalur(page).locator('[data-isi="kritis_terlambat"]')).toHaveCount(1)
})
