import { bagian, bukaDashboard, catatApi, ENDPOINT_DASHBOARD, expect, stubLis, test } from './lis'

/** Tampilan per peran (skenario dashboard_ramai). */

test('ADMIN: kritis lewat batas memakai "Lihat" (bukan tombol merah), tombol kepala lengkap', async ({ page, context }) => {
  await stubLis(context, 'ADMIN')
  await bukaDashboard(page, 'dashboard_ramai')
  const kritis = bagian.perlu(page).locator('li.item[data-jenis="kritis_terlambat"]')
  await expect(kritis.getByRole('link', { name: 'Lihat', exact: true })).toBeVisible()
  await expect(kritis.getByRole('link', { name: 'Lihat', exact: true })).not.toHaveClass(/utama/)
  await expect(page.getByRole('link', { name: 'Laporkan sekarang' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Cari pasien atau order' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Registrasi pasien' })).toBeVisible()
})

test('ANALIS: "Laporkan sekarang" sebagai tombol utama merah', async ({ page, context }) => {
  await stubLis(context, 'ANALIS')
  await bukaDashboard(page, 'dashboard_ramai')
  const tombol = bagian.perlu(page).getByRole('link', { name: 'Laporkan sekarang' })
  await expect(tombol).toBeVisible()
  await expect(tombol).toHaveClass(/utama/)
  await expect(tombol).toHaveCSS('background-color', 'rgb(201, 51, 52)')
})

test('DOKTER_PK: tanpa "Registrasi pasien"; menunggu sampling dan belum diterima lab teks biasa tanpa penanda', async ({ page, context }) => {
  await stubLis(context, 'DOKTER_PK')
  await bukaDashboard(page, 'dashboard_ramai')
  await expect(page.getByRole('link', { name: 'Registrasi pasien' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Cari pasien atau order' })).toBeVisible()
  const tahap = bagian.alur(page).locator('ol.alur > li')
  for (const i of [0, 1]) {
    await expect(tahap.nth(i).getByRole('link')).toHaveCount(0)
    await expect(tahap.nth(i).getByText('Buka daftar')).toHaveCount(0)
  }
  for (const i of [2, 3, 4]) {
    await expect(tahap.nth(i).getByRole('link')).toHaveCount(1)
    await expect(tahap.nth(i).getByText('Buka daftar')).toBeVisible()
  }
})

for (const peran of ['SAMPLING', 'KASIR'] as const) {
  test(`${peran}: tetap dashboard lama, tanpa permintaan endpoint dashboard`, async ({ page, context }) => {
    await stubLis(context, peran)
    const api = catatApi(page)
    await page.goto('/dashboard?scenario=dashboard_ramai')
    await expect(page.getByRole('heading', { name: 'Pasien belum selesai' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Perlu tindakan sekarang' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Alur sampel, yang belum selesai' })).toHaveCount(0)
    await expect(page.locator('.kepala-dashboard')).toHaveCount(0)
    await page.waitForTimeout(1000)
    expect(api.daftar.filter((p) => ENDPOINT_DASHBOARD.includes(p))).toEqual([])
  })
}
