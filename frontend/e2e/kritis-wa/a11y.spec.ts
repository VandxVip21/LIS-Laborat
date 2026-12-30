import AxeBuilder from '@axe-core/playwright'
import type { Page, TestInfo } from '@playwright/test'
import { expect, HP, masukOtp, sampaiHasil, simulasikan, stubLis, test, URL_DOKTER } from './lis'

/**
 * Pemeriksaan aksesibilitas otomatis (axe-core, aturan WCAG 2.0/2.1 A dan AA) di layar utama fitur.
 * Target: tidak ada pelanggaran berdampak "serious" atau "critical". Hasil lengkap (termasuk "moderate"/"minor")
 * dilampirkan ke laporan test sebagai JSON.
 */
const TAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

/** `cakupan` membatasi pemeriksaan ke bagian fitur ini di halaman lab; halaman dokter diperiksa utuh. */
async function periksa(page: Page, info: TestInfo, nama: string, cakupan: string[] = []) {
  // Tunggu animasi masuk (modal, laci) selesai supaya warna yang diperiksa adalah warna akhirnya.
  await page.waitForTimeout(400)
  let axe = new AxeBuilder({ page }).withTags(TAG)
  for (const c of cakupan) axe = axe.include(c)
  const hasil = await axe.analyze()
  await info.attach(`axe-${nama}.json`, { body: JSON.stringify(hasil.violations, null, 2), contentType: 'application/json' })
  // Untuk kontras: tampilkan pasangan warna dan rasionya, bukan hanya selektor, supaya mudah dilacak ke token.
  const rinci = (n: (typeof hasil.violations)[number]['nodes'][number]) => {
    const d = n.any[0]?.data as { fgColor?: string; bgColor?: string; contrastRatio?: number } | undefined
    return d?.contrastRatio ? `${n.target.join(' ')} (${d.fgColor} di ${d.bgColor}, ${d.contrastRatio}:1)` : n.target.join(' ')
  }
  // Temuan ringan (moderate/minor) tidak menggagalkan test, tetapi dicetak supaya terlihat di output.
  const ringan = hasil.violations.filter((v) => v.impact === 'moderate' || v.impact === 'minor')
  console.log(ringan.length
    ? ringan.map((v) => `[axe ${nama}] ${v.impact} ${v.id} (${v.nodes.length} elemen): ${v.help} → ${v.nodes.map(rinci).join(' | ')}`).join('\n')
    : `[axe ${nama}] tidak ada temuan moderate/minor`)
  const berat = hasil.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.impact} ${v.id}: ${v.help} → ${v.nodes.map(rinci).join(' | ')}`)
  expect(berat, `pelanggaran serious/critical di ${nama}`).toEqual([])
}

test.describe('lab', () => {
  test.beforeEach(async ({ context }) => { await stubLis(context, 'ANALIS') })

  test('modal nilai kritis (antrean, berbunyi)', async ({ page }, info) => {
    await page.goto('/nilai-kritis?scenario=multi_critical')
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await periksa(page, info, 'modal-kritis', ['[role=alertdialog]'])
  })

  test('formulir penanganan, kosong dan dengan galat', async ({ page }, info) => {
    await page.goto('/nilai-kritis?scenario=critical')
    const modal = page.getByRole('alertdialog')
    await modal.getByRole('button', { name: 'Tangani', exact: true }).click()
    await expect(modal.getByRole('heading', { name: 'Catat laporan nilai kritis' })).toBeVisible()
    await periksa(page, info, 'formulir', ['[role=alertdialog]'])
    await modal.getByRole('button', { name: 'Simpan dan tutup kasus' }).click()
    await expect(modal.getByText('Laporan belum bisa disimpan. Lengkapi isian yang ditandai.')).toBeVisible()
    await periksa(page, info, 'formulir-galat', ['[role=alertdialog]'])
  })

  test('daftar nilai kritis hari ini dan banner suara', async ({ page }, info) => {
    await page.goto('/nilai-kritis?scenario=escalated')
    // Eskalasi membuka modal; tangani dulu supaya daftar di belakangnya bisa diperiksa.
    await page.getByRole('alertdialog').getByRole('button', { name: 'Tangani', exact: true }).click()
    await expect(page.getByRole('alertdialog')).toBeHidden()
    await periksa(page, info, 'daftar-kritis', ['.daftar', '.alarm-kritis'])
  })

  for (const skenario of ['wa_failed', 'reply_unrecognized', 'replied_rerun']) {
    test(`panel WhatsApp lab: ${skenario}`, async ({ page }, info) => {
      await page.goto(`/hasil?tahap=validasi&scenario=${skenario}`)
      await expect(page.locator('.validasi-wa tbody tr').first()).toBeVisible()
      await periksa(page, info, `panel-wa-${skenario}`, ['.validasi-wa'])
    })
  }

  test('laci riwayat WhatsApp', async ({ page }, info) => {
    await page.goto('/hasil?tahap=validasi&scenario=wa_failed')
    await page.locator('.validasi-wa tr[data-id="7010"]').getByRole('button', { name: 'Riwayat' }).click()
    await expect(page.getByRole('dialog').getByText('Pesan keluar').first()).toBeVisible()
    await periksa(page, info, 'laci-riwayat', ['.n-drawer'])
  })
})

test.describe('lab, Dokter PK', () => {
  test.beforeEach(async ({ context }) => { await stubLis(context, 'DOKTER_PK') })

  test('dialog laporan dari daftar nilai kritis', async ({ page }, info) => {
    await page.goto('/nilai-kritis?scenario=critical')
    await page.getByRole('button', { name: 'Tangani dan lapor' }).click()
    const dialog = page.getByRole('dialog', { name: 'Catat laporan nilai kritis' })
    await expect(dialog).toBeVisible()
    await periksa(page, info, 'dialog-lapor-dokter-pk', ['.lapor-dialog'])
    await dialog.getByRole('button', { name: 'Simpan dan tutup kasus' }).click()
    await expect(dialog.getByText('Laporan belum bisa disimpan. Lengkapi isian yang ditandai.')).toBeVisible()
    await periksa(page, info, 'dialog-lapor-dokter-pk-galat', ['.lapor-dialog'])
  })
})

test.describe('halaman dokter', () => {
  test.use(HP)
  test.beforeEach(async ({ context }) => { await stubLis(context, null) })

  test('dengan OTP (with_otp): pembuka, OTP, dan OTP salah', async ({ page }, info) => {
    await page.goto(URL_DOKTER('with_otp'))
    await expect(page.getByRole('button', { name: 'Kirim kode OTP' })).toBeVisible()
    await periksa(page, info, 'dokter-pembuka')
    await page.getByRole('button', { name: 'Kirim kode OTP' }).click()
    await expect(page.getByLabel('Kode OTP')).toBeVisible()
    await periksa(page, info, 'dokter-otp')
    await masukOtp(page, '000000')
    await expect(page.getByText('Kode OTP salah.')).toBeVisible()
    await periksa(page, info, 'dokter-otp-salah')
  })

  test('hasil: menunggu, tidak dikenali, disetujui', async ({ page }, info) => {
    await sampaiHasil(page, 'waiting_reply')
    // Termasuk label "Mode uji coba" di kop (tahap uji coba tanpa OTP).
    await expect(page.locator('[data-mode-uji-coba]')).toBeVisible()
    await periksa(page, info, 'dokter-menunggu')
    await simulasikan(page, 'Tidak dikenali')
    await expect(page.locator('#judul-status')).toHaveText(/tidak dikenali/)
    await periksa(page, info, 'dokter-tidak-dikenali')
    await simulasikan(page, 'SETUJU + catatan')
    await expect(page.locator('#judul-status')).toHaveText(/^Disetujui/)
    await periksa(page, info, 'dokter-disetujui')
  })

  test('hasil: diminta ulang', async ({ page }, info) => {
    await sampaiHasil(page, 'replied_rerun')
    await expect(page.locator('#judul-status')).toHaveText(/^Diminta ulang/)
    await periksa(page, info, 'dokter-diminta-ulang')
  })

  for (const [skenario, judul] of [
    ['expired', 'Tautan sudah kedaluwarsa'],
    ['used', 'Tautan sudah dipakai'],
    ['revoked', 'Tautan dibatalkan laboratorium'],
    ['network_error', 'Tidak bisa terhubung'],
  ] as const) {
    test(`layar akhir: ${skenario}`, async ({ page }, info) => {
      await page.goto(URL_DOKTER(skenario))
      await expect(page.getByRole('heading', { name: judul })).toBeVisible()
      await periksa(page, info, `dokter-${skenario}`)
    })
  }

  test('layar akhir: sudah divalidasi dokter lain', async ({ page }, info) => {
    await page.goto(URL_DOKTER('conflict'))
    await expect(page.getByRole('heading', { name: 'Hasil sudah divalidasi dokter lain' })).toBeVisible()
    await periksa(page, info, 'dokter-conflict')
  })

  test('peringatan tidak aktif dan keluar otomatis', async ({ page }, info) => {
    await page.clock.install()
    await sampaiHasil(page, 'waiting_reply')
    await page.clock.fastForward('09:05')
    await expect(page.getByRole('button', { name: 'Tetap masuk' })).toBeVisible()
    await periksa(page, info, 'dokter-peringatan-idle')
    await page.clock.fastForward('01:00')
    await expect(page.getByRole('heading', { name: 'Anda keluar otomatis' })).toBeVisible()
    await periksa(page, info, 'dokter-keluar-otomatis')
  })
})
