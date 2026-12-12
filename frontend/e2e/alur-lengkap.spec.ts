import { expect, test, type Browser, type Page } from '@playwright/test'
import path from 'node:path'

// Satu skenario dari registrasi sampai cetak hasil. Tiap langkah memakai akun dengan peran yang sesuai.
// Akun dibuat oleh backend/scripts/siapkan_e2e.py dengan password awal yang wajib diganti saat masuk pertama.
const AWAL = 'awalan12345'
const BARU = 'Labuji-2026'
const GAMBAR = path.resolve(import.meta.dirname, '../../docs/images')
const sudahGanti = new Set<string>()

async function masuk(browser: Browser, username: string): Promise<Page> {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  await p.goto('/masuk')
  await p.fill('input[name=username]', username)
  await p.fill('input[name=password]', sudahGanti.has(username) ? BARU : AWAL)
  await p.click('button[type=submit]')
  if (!sudahGanti.has(username)) {
    await p.waitForURL(/ganti-password/)
    const isian = p.locator('input[type=password]')
    await isian.nth(0).fill(AWAL)
    await isian.nth(1).fill(BARU)
    await isian.nth(2).fill(BARU)
    await p.click('button:has-text("Simpan password")')
    sudahGanti.add(username)
  }
  await p.waitForURL((u) => !/masuk|ganti-password/.test(u.pathname))
  return p
}

// Halaman panjang: perbesar viewport setinggi isi (sidebar sticky tidak ikut terpotong seperti pada fullPage).
async function foto(p: Page, nama: string, penuh = false) {
  const awal = p.viewportSize()!
  if (penuh) {
    const tinggi = await p.evaluate(() => document.documentElement.scrollHeight)
    await p.setViewportSize({ width: awal.width, height: Math.max(awal.height, tinggi) })
  }
  await p.screenshot({ path: `${GAMBAR}/web-${nama}.png` })
  if (penuh) await p.setViewportSize(awal)
}

test('alur lengkap: registrasi sampai cetak hasil', async ({ browser }) => {
  // 1. SAMPLING: pasien baru, order DL + GDS CITO
  const s = await masuk(browser, 'sampling1')
  await s.goto('/registrasi')
  await s.fill('input[placeholder="No. RM, NIK, atau nama pasien"]', 'Dewi Lestari')
  await s.click('button:has-text("Daftarkan pasien baru")')
  await s.locator('.n-form-item', { hasText: 'No. RM' }).locator('input').fill('078812')
  await s.locator('.n-form-item', { hasText: 'Tanggal lahir' }).locator('input').fill('21-04-1988')
  await s.keyboard.press('Enter')
  await s.locator('.n-form-item', { hasText: 'No. HP' }).locator('input').click()
  await s.click('button:has-text("Simpan pasien")')
  await s.locator('.katalog label', { hasText: 'Darah Lengkap' }).click()
  await s.locator('.katalog label', { hasText: 'Glukosa Sewaktu' }).click()
  await s.locator('.n-radio-button', { hasText: 'CITO' }).click()
  await s.locator('.n-form-item', { hasText: 'Dokter pengirim' }).locator('.n-base-selection').click()
  await s.locator('.n-base-select-option', { hasText: 'dr. Andi' }).click()
  await s.locator('.n-form-item', { hasText: 'Diagnosa klinis' }).locator('input').fill('Febris hari ke-4')
  await foto(s, 'registrasi', true)
  await s.click('button:has-text("Simpan order")')
  await s.waitForURL(/\/order\/\d+$/)
  const orderId = s.url().split('/').pop()!
  await expect(s.locator('.no-lab')).toBeVisible()
  await foto(s, 'order-detail', true)

  // Label: satu barcode per tabung
  await s.goto(`/cetak/label/${orderId}?cetak=0`)
  await expect(s.locator('svg.bc')).toHaveCount(2)
  await expect(s.locator('svg.bc rect').first()).toBeAttached()
  const barcode = (await s.evaluate(async (id) => {
    const r = await fetch(`/api/v1/cetak/label/${id}`)
    return (await r.json()).label.map((l: { barcode: string }) => l.barcode)
  }, orderId)) as string[]
  await s.screenshot({ path: `${GAMBAR}/web-label.png`, clip: { x: 0, y: 0, width: 420, height: 300 } })

  // Ambil kedua tabung
  await s.goto('/sampling')
  const kartu = s.locator('article.order', { hasText: 'Dewi Lestari' })
  await expect(kartu.locator('button:has-text("Sudah diambil")')).toHaveCount(2)
  await foto(s, 'sampling')
  for (let i = 0; i < 2; i++) {
    await kartu.locator('button:has-text("Sudah diambil")').first().click()
    await expect(kartu.locator('button:has-text("Sudah diambil")')).toHaveCount(1 - i)
  }

  // 2. ANALIS: terima tabung dengan scan
  const a = await masuk(browser, 'analis1')
  await a.goto('/penerimaan')
  await expect(a.locator('.scan input')).toBeFocused()
  for (const bc of barcode) {
    await a.keyboard.type(bc)
    await a.keyboard.press('Enter')
    await expect(a.locator('.status-besar')).toHaveText('Diterima')
  }
  await foto(a, 'penerimaan')

  // Isi hasil
  await a.goto('/hasil')
  await expect(a.locator('tbody tr', { hasText: 'Dewi Lestari' })).toBeVisible()
  await foto(a, 'hasil-daftar')
  await a.goto(`/hasil/order/${orderId}`)
  const nilai: Record<string, string> = { Hemoglobin: '12.4', Leukosit: '3,10', Hematokrit: '44.8', Trombosit: '18', 'Glukosa Sewaktu': '118' }
  for (const [nama, v] of Object.entries(nilai)) await a.fill(`[aria-label="Hasil ${nama}"]`, v)
  await a.click('#tombol-simpan')
  await expect(a.locator('.n-message', { hasText: '5 hasil disimpan' })).toBeVisible()
  await expect(a.locator('tr', { hasText: 'Trombosit' }).locator('.flag')).toHaveText('LL')
  await a.waitForTimeout(500) // biar animasi tombol selesai sebelum screenshot
  await foto(a, 'hasil-isi', true)

  // Verifikasi ditolak sampai nilai kritis dilaporkan
  await a.click('button:has-text("Verifikasi")')
  await expect(a.locator('.n-message', { hasText: 'Laporkan nilai kritis' })).toContainText('PLT')
  await a.click('button:has-text("Lapor nilai kritis")')
  await a.fill('.n-dialog input[placeholder*="Nama dokter"]', 'dr. Andi (IGD)')
  await foto(a, 'lapor-kritis')
  await a.click('.n-dialog button:has-text("Simpan laporan")')
  await expect(a.locator('.n-message', { hasText: 'Laporan nilai kritis PLT disimpan' })).toBeVisible()
  await a.click('button:has-text("Verifikasi")')
  await expect(a.locator('.n-message', { hasText: '5 hasil diverifikasi' })).toBeVisible()

  // 3. DOKTER_PK: validasi
  const d = await masuk(browser, 'drpk1')
  await d.goto('/hasil?tahap=validasi')
  await d.locator('tbody tr', { hasText: 'Dewi Lestari' }).click()
  await d.waitForURL(/\/hasil\/order\//)
  await d.click('button:has-text("Validasi")')
  await expect(d.locator('.n-message', { hasText: '5 hasil divalidasi' })).toBeVisible()
  await expect(d.locator('.status-order')).toContainText('Selesai')
  await foto(d, 'validasi', true)

  // Cetak hasil
  await d.goto(`/cetak/hasil/${orderId}`)
  await expect(d.locator('.hasil tr', { hasText: 'Trombosit' })).toContainText('LL')
  await expect(d.locator('.validator')).toContainText('dr. Validator Uji, Sp.PK')
  await foto(d, 'cetak-hasil', true)
})
