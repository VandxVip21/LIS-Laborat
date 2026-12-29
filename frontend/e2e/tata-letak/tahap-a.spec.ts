import type { Page } from '@playwright/test'
import {
  buka, didalam, expect, INVENTORY_RAMAI, jalur, KALIMAT_RAMAI, lebarDokumen, menu, PERINGATAN_RAMAI, stubLis, test,
} from './lis'

/**
 * Tahap A audit tata letak, server mock (semua flag fitur baru menyala), peran ADMIN.
 * - T-03: halaman Nilai kritis dan Hasil › Perlu validasi tidak lebih lebar dari layar.
 * - T-01: semua notifikasi global dalam satu jalur satu baris; kalimat lengkapnya tetap tersedia; butir yang isinya
 *   sudah tampil di halaman tujuan tidak diulang di halaman itu.
 * - T-02: menu berlencana (Inventory) terlihat di layar 768 px; ada tanda bila menu masih bisa digulir; menu bisa
 *   dicapai dengan Tab.
 */

/** Notifikasi global di atas judul halaman, dari sumber mana pun (AppLayout atau AlarmProvider). */
const butirNotifikasi = (page: Page) => page.locator('main :is(.eskalasi, .pantau) :is(a, button):visible')
const KALIMAT_BARU_3 = '3 nilai kritis baru belum ditangani analis'

test.describe('T-03 halaman tidak melebar', () => {
  test.beforeEach(async ({ context }) => { await stubLis(context, 'ADMIN') })

  for (const [url, judul] of [['/nilai-kritis?scenario=normal', 'Nilai kritis'], ['/hasil?tahap=validasi&scenario=wa_failed', 'Hasil']]) {
    test(`${url}: lebar dokumen tidak melebihi layar`, async ({ page }) => {
      await buka(page, url, judul)
      await expect(page.locator('table').first()).toBeVisible()
      const { dokumen, layar } = await lebarDokumen(page)
      expect(dokumen, 'lebar dokumen (scrollWidth)').toBeLessThanOrEqual(layar)
    })
  }
})

test.describe('T-01 jalur notifikasi', () => {
  test.beforeEach(async ({ context }) => { await stubLis(context, 'ADMIN', { peringatan: PERINGATAN_RAMAI }) })

  test('paling ramai (eskalasi + nilai kritis baru): satu baris, semua kalimat lengkap tetap tersedia', async ({ page }) => {
    await buka(page, '/order?scenario=multi_critical', 'Daftar order')
    await expect(jalur(page)).toContainText(KALIMAT_BARU_3)
    const atas = await butirNotifikasi(page).evaluateAll((el) => el.map((e) => Math.round(e.getBoundingClientRect().top)))
    expect(atas.length).toBeGreaterThan(0)
    expect(new Set(atas).size, `baris notifikasi (top tiap butir: ${atas.join(', ')})`).toBe(1)

    // Kesetaraan: kalimat lengkap banner lama tetap ada (untuk pembaca layar dan di daftar lengkap).
    for (const kalimat of [...Object.values(KALIMAT_RAMAI), KALIMAT_BARU_3]) await expect(jalur(page)).toContainText(kalimat)

    // Butir yang tidak muat satu baris ada di daftar lengkap "+N lainnya", yang memuat semua kalimat.
    const lainnya = jalur(page).locator('.lainnya')
    if (await lainnya.isVisible()) {
      await lainnya.click()
      const daftar = page.locator('#daftar-notifikasi')
      await expect(daftar).toBeVisible()
      for (const kalimat of [...Object.values(KALIMAT_RAMAI), KALIMAT_BARU_3]) await expect(daftar).toContainText(kalimat)
      await page.keyboard.press('Escape')
      await expect(daftar).toBeHidden()
      await expect(lainnya).toBeFocused()
    }
  })

  // Skenario dashboard_ramai: /hasil/peringatan dan /alat/status sama-sama dari MSW, jadi datanya sejalan
  // (layanan interfacing mati, 1 nilai kritis terlambat). Stub peringatan di atas tidak dipakai di skenario ini.
  test('di Alat lab: butir layanan dan pesan alat tidak diulang, halaman sendiri menampilkannya', async ({ page }) => {
    await buka(page, '/order?scenario=dashboard_ramai', 'Daftar order')
    await expect(jalur(page).locator('[data-isi="layanan_alat_mati"]')).toHaveCount(1)
    await buka(page, '/alat?scenario=dashboard_ramai', 'Alat lab')
    await expect(page.getByText('Layanan interfacing tidak berjalan.')).toBeVisible()
    await expect(jalur(page).locator('[data-isi="layanan_alat_mati"]')).toHaveCount(0)
    await expect(jalur(page).locator('[data-isi="pesan_alat_perlu_tindakan"]')).toHaveCount(0)
    await expect(jalur(page).locator('[data-isi="kritis_terlambat"]')).toHaveCount(1)
  })

  test('di Nilai kritis: butir nilai kritis tidak diulang; di halaman lain mengarah ke Nilai kritis', async ({ page }) => {
    await buka(page, '/order?scenario=multi_critical', 'Daftar order')
    await expect(jalur(page).locator('[data-isi="kritis_terlambat"]')).toHaveAttribute('href', '/nilai-kritis')
    await buka(page, '/nilai-kritis?scenario=multi_critical', 'Nilai kritis')
    await expect(page.locator('.daftar tbody tr').first()).toBeVisible()
    await expect(jalur(page).locator('[data-isi="kritis_terlambat"]')).toHaveCount(0)
    await expect(page.locator('main').getByText(KALIMAT_BARU_3)).toHaveCount(0)
    await expect(jalur(page).locator('[data-isi="revisi_belum_disampaikan"]')).toHaveCount(1)
  })
})

test.describe('T-02 menu samping', () => {
  test.beforeEach(async ({ context }) => { await stubLis(context, 'ADMIN', { inventory: INVENTORY_RAMAI }) })

  test('menu Inventory berlencana terlihat utuh tanpa menggulir menu', async ({ page }) => {
    await buka(page, '/order', 'Daftar order')
    const inventory = menu(page).getByRole('link', { name: /^Inventory/ })
    await expect(inventory.locator('.lencana')).toHaveText(/36/)
    expect(await didalam(inventory, menu(page)), 'Inventory di dalam area menu yang terlihat').toBe(true)
  })

  test('menu yang masih bisa digulir diberi tanda; tanda hilang setelah digulir sampai bawah', async ({ page }) => {
    await buka(page, '/order', 'Daftar order')
    const nav = menu(page)
    const bisaGulir = await nav.evaluate((el) => el.scrollHeight > el.clientHeight + 1)
    const tanda = page.locator('.lanjut-menu')
    if (!bisaGulir) {
      await expect(tanda).toHaveCount(0)
      return
    }
    await expect(tanda).toBeVisible()
    await nav.evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
    await expect(tanda).toHaveCount(0)
  })

  test('Tab mencapai menu Inventory dan Audit log, dan keduanya tergulir ke dalam tampilan', async ({ page }) => {
    await buka(page, '/order', 'Daftar order')
    await menu(page).getByRole('link').first().focus()
    for (const nama of [/^Inventory/, /^Audit log/]) {
      const tujuan = menu(page).getByRole('link', { name: nama })
      for (let i = 0; i < 30 && !(await tujuan.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
      await expect(tujuan).toBeFocused()
      expect(await didalam(tujuan, menu(page)), `${nama} terlihat setelah difokus`).toBe(true)
    }
  })
})
