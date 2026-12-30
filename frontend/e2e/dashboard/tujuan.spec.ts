import type { Page } from '@playwright/test'
import { bagian, bukaDashboard, expect, stubLis, test, type Peran } from './lis'

/**
 * Tujuan tombol dan tautan Dashboard (server mock: flag kritis-wa menyala).
 * Tujuan saat kritis-wa mati ada di kritis-wa-mati.spec.ts.
 */
async function buka(page: Page, peran: Peran, skenario: 'dashboard_ramai' | 'dashboard_ramai_rinci' = 'dashboard_ramai') {
  await stubLis(page.context(), peran, { lainKosong: true })
  await bukaDashboard(page, skenario)
}
const jalur = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search }

test('kritis-wa menyala: "Laporkan sekarang" (ANALIS) membuka halaman Nilai kritis', async ({ page }) => {
  await buka(page, 'ANALIS')
  await bagian.perlu(page).getByRole('link', { name: 'Laporkan sekarang' }).click()
  await expect(page).toHaveURL(/\/nilai-kritis$/)
})

test('kritis-wa menyala: "Lihat" (ADMIN) membuka halaman Nilai kritis', async ({ page }) => {
  await buka(page, 'ADMIN')
  await bagian.perlu(page).getByRole('link', { name: 'Lihat', exact: true }).click()
  await expect(page).toHaveURL(/\/nilai-kritis$/)
})

test('kritis-wa menyala: rincian kritis tersedia tetap ke Nilai kritis, bukan ke order', async ({ page }) => {
  await buka(page, 'ANALIS', 'dashboard_ramai_rinci')
  await bagian.perlu(page).getByRole('link', { name: 'Laporkan sekarang' }).click()
  await expect(page).toHaveURL(/\/nilai-kritis$/)
})

test('"Buka Alat lab" dan "Isi QC" membuka halamannya', async ({ page }) => {
  await buka(page, 'ANALIS')
  await bagian.perlu(page).getByRole('link', { name: 'Buka Alat lab' }).click()
  await expect(page).toHaveURL(/\/alat$/)
  await bukaDashboard(page, 'dashboard_ramai')
  await bagian.perlu(page).getByRole('link', { name: 'Isi QC' }).click()
  await expect(page).toHaveURL(/\/qc$/)
})

const TAHAP: [string, string][] = [
  ['Menunggu sampling', '/sampling'], ['Belum diterima lab', '/penerimaan'], ['Hasil belum diisi', '/hasil?tahap=isi'],
  ['Menunggu verifikasi', '/hasil?tahap=verifikasi'], ['Menunggu validasi dokter', '/hasil?tahap=validasi'],
]
for (const [label, tujuan] of TAHAP) {
  test(`tahap alur sampel "${label}" (ANALIS) membuka ${tujuan}`, async ({ page }) => {
    await buka(page, 'ANALIS')
    await bagian.alur(page).getByRole('link', { name: new RegExp(`^${label}`) }).click()
    await expect.poll(() => jalur(page)).toBe(tujuan)
  })
}

test('"Revisi belum disampaikan" (ANALIS) membuka Hasil tahap revisi', async ({ page }) => {
  await buka(page, 'ANALIS')
  await bagian.alur(page).getByRole('link', { name: /^Revisi belum disampaikan/ }).click()
  await expect.poll(() => jalur(page)).toBe('/hasil?tahap=revisi')
})

// KOORDINATOR mewarisi hak ANALIS (lib/peran.ts, WARISAN), jadi boleh membuka Sampling dan diarahkan ke sana.
for (const [peran, tujuan] of [['ANALIS', '/sampling'], ['ADMIN', '/sampling'], ['KOORDINATOR', '/sampling'], ['DOKTER_PK', '/laporan']] as const) {
  test(`"Tabung ditolak" (${peran}) membuka ${tujuan}`, async ({ page }) => {
    await buka(page, peran)
    await bagian.alur(page).getByRole('link', { name: /^Tabung ditolak/ }).click()
    await expect.poll(() => jalur(page)).toBe(tujuan)
  })
}

test('"Pasien order kemarin" melompat ke panel serah terima dan memindahkan fokus ke sana', async ({ page }) => {
  await buka(page, 'ANALIS', 'dashboard_ramai_rinci')
  const panel = page.locator('#pasien-belum-selesai')
  await bagian.alur(page).getByRole('link', { name: /^Pasien order kemarin yang belum selesai/ }).click()
  await expect(panel).toBeFocused()
  await expect(panel).toBeInViewport()
  await expect.poll(() => jalur(page)).toBe('/dashboard?scenario=dashboard_ramai_rinci')
})

test('tabel Alat lab: nama alat dan pesan perlu tindakan menuju Alat lab, "Lihat semua" juga', async ({ page }) => {
  await buka(page, 'ANALIS')
  await bagian.alat(page).getByRole('link', { name: 'Lihat semua' }).click()
  await expect(page).toHaveURL(/\/alat$/)
  await bukaDashboard(page, 'dashboard_ramai')
  await bagian.alat(page).getByRole('link', { name: 'Kimia 01' }).click()
  await expect(page).toHaveURL(/\/alat/)
  await bukaDashboard(page, 'dashboard_ramai')
  await bagian.alat(page).getByRole('link', { name: '1 pesan' }).click()
  await expect(page).toHaveURL(/\/alat/)
})
