import AxeBuilder from '@axe-core/playwright'
import type { Page, TestInfo } from '@playwright/test'
import { bagian, bukaDashboard, expect, SKENARIO, stubLis, test, type Peran, type Skenario } from './lis'

/**
 * axe-core (WCAG 2.0/2.1 A dan AA) di seluruh halaman Dashboard untuk semua skenario, termasuk keadaan gagal dan
 * memuat, di 1440x900 dan 1024x768 (proyek mock-1440 / mock-1024). Target: tidak ada pelanggaran serious/critical.
 * Temuan ringan dicetak dan dilampirkan sebagai JSON.
 */
const TAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

async function periksa(page: Page, info: TestInfo, nama: string) {
  const hasil = await new AxeBuilder({ page }).withTags(TAG).analyze()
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

const KASUS: { skenario: Skenario; peran: Peran }[] = [
  ...SKENARIO.map((skenario) => ({ skenario, peran: 'ANALIS' as Peran })),
  { skenario: 'dashboard_galat', peran: 'ANALIS' },
  { skenario: 'dashboard_memuat', peran: 'ANALIS' },
  { skenario: 'dashboard_ramai', peran: 'ADMIN' },
  { skenario: 'dashboard_ramai', peran: 'DOKTER_PK' },
]

for (const { skenario, peran } of KASUS) {
  test(`axe ${skenario} (${peran})`, async ({ page, context }, info) => {
    await stubLis(context, peran)
    await bukaDashboard(page, skenario)
    if (skenario === 'dashboard_galat') await expect(bagian.alat(page).getByText('Gagal memuat bagian ini.')).toBeVisible({ timeout: 15_000 })
    if (skenario === 'dashboard_galat_sebagian') {
      await expect(bagian.alat(page).getByText('Data terakhir dan keterangan alat tidak bisa dimuat.')).toBeVisible({ timeout: 15_000 })
    }
    if (skenario !== 'dashboard_memuat' && skenario !== 'dashboard_galat') await expect(page.getByText(/terakhir pukul/)).toBeVisible()
    await periksa(page, info, `${skenario}-${peran}-${info.project.name}`)
  })
}
