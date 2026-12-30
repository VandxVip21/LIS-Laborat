import AxeBuilder from '@axe-core/playwright'
import type { Page, TestInfo } from '@playwright/test'
import { bukaAlat, dialog, expect, HP, stubLis, tampilan, test, tombolBaris } from './lis'

/**
 * axe-core (WCAG 2.0/2.1 A dan AA) di daftar, form, dan pop-up tiap hasil, pada 1440x900 dan 390x844.
 * Target: tidak ada pelanggaran "serious"/"critical". Temuan ringan dicetak dan dilampirkan sebagai JSON.
 */
const TAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

async function periksa(page: Page, info: TestInfo, nama: string, cakupan: string) {
  await page.waitForTimeout(400) // animasi masuk selesai, supaya warna yang diperiksa adalah warna akhir
  const hasil = await new AxeBuilder({ page }).withTags(TAG).include(cakupan).analyze()
  await info.attach(`axe-${nama}.json`, { body: JSON.stringify(hasil.violations, null, 2), contentType: 'application/json' })
  const rinci = (n: (typeof hasil.violations)[number]['nodes'][number]) => {
    const d = n.any[0]?.data as { fgColor?: string; bgColor?: string; contrastRatio?: number } | undefined
    return d?.contrastRatio ? `${n.target.join(' ')} (${d.fgColor} di ${d.bgColor}, ${d.contrastRatio}:1)` : n.target.join(' ')
  }
  const ringan = hasil.violations.filter((v) => v.impact === 'moderate' || v.impact === 'minor')
  console.log(ringan.length
    ? ringan.map((v) => `[axe ${nama}] ${v.impact} ${v.id} (${v.nodes.length} elemen): ${v.help} → ${v.nodes.map(rinci).join(' | ')}`).join('\n')
    : `[axe ${nama}] tidak ada temuan moderate/minor`)
  const berat = hasil.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.impact} ${v.id}: ${v.help} → ${v.nodes.map(rinci).join(' | ')}`)
  expect(berat, `pelanggaran serious/critical di ${nama}`).toEqual([])
}

type Hasil = { nama: string; skenario: string; tombol: 'Hubungkan' | 'Uji koneksi'; alat: string; tampil: string; batalkan?: boolean; tesLain?: boolean }
const HASIL: Hasil[] = [
  { nama: 'popup-berjalan', skenario: 'alat_lambat', tombol: 'Hubungkan', alat: 'Kimia 01', tampil: 'berjalan' },
  { nama: 'popup-berhasil', skenario: 'alat_ok', tombol: 'Hubungkan', alat: 'Kimia 01', tampil: 'berhasil' },
  { nama: 'popup-siap', skenario: 'alat_siap_menerima', tombol: 'Uji koneksi', alat: 'Hematologi 01', tampil: 'siap' },
  { nama: 'popup-gagal', skenario: 'alat_timeout', tombol: 'Hubungkan', alat: 'Kimia 01', tampil: 'gagal' },
  { nama: 'popup-layanan-mati', skenario: 'alat_layanan_mati', tombol: 'Hubungkan', alat: 'Kimia 01', tampil: 'gagal' },
  { nama: 'popup-dibatalkan', skenario: 'alat_lambat', tombol: 'Hubungkan', alat: 'Kimia 01', tampil: 'dibatalkan', batalkan: true },
  { nama: 'popup-tes-lain', skenario: 'alat_lambat', tombol: 'Hubungkan', alat: 'Kimia 01', tampil: 'galat', tesLain: true },
]

for (const [ukuran, opsi] of [['1440x900', {}], ['390x844', HP]] as const) {
  test.describe(ukuran, () => {
    test.use(opsi)
    test.beforeEach(async ({ context }) => { await stubLis(context, 'ADMIN') })

    test('daftar, form kosong, form dengan galat', async ({ page }, info) => {
      await bukaAlat(page)
      await periksa(page, info, `daftar-${ukuran}`, '.daftar-alat')
      await page.getByRole('button', { name: 'Tambah alat' }).click()
      const form = page.getByRole('dialog', { name: 'Tambah alat' })
      await expect(form).toBeVisible()
      await periksa(page, info, `form-${ukuran}`, '.form-alat')
      await form.getByRole('button', { name: /LIS sebagai client/ }).click()
      await form.getByRole('button', { name: 'Simpan' }).click()
      await expect(form.locator('.galat').first()).toBeVisible()
      await periksa(page, info, `form-galat-${ukuran}`, '.form-alat')
    })

    for (const h of HASIL) {
      test(h.nama, async ({ page }, info) => {
        await bukaAlat(page, h.skenario)
        if (h.tesLain) {
          await page.evaluate(() => fetch('/api/v1/alat/103/connection-tests', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'lis' }, body: '{}',
          }))
        }
        await tombolBaris(page, h.tombol, h.alat).click()
        if (h.batalkan) {
          await tampilan(page, 'berjalan')
          await dialog(page).getByRole('button', { name: 'Batalkan', exact: true }).click()
        }
        await tampilan(page, h.tampil)
        await periksa(page, info, `${h.nama}-${ukuran}`, '.dialog-koneksi')
      })
    }
  })
}
