import type { Page } from '@playwright/test'
import { buka, expect, foto, fotoAktif, INVENTORY_RAMAI, PERINGATAN_RAMAI, stubLis, test, type Foto } from './lis'

/**
 * T-03: tunggu baris tabel pertama (data mock dimuat setelah judul tampil), lalu gulir HALAMAN mendatar sejauh mungkin.
 * Sebelum perbaikan halaman lebih lebar dari layar, jadi seluruh halaman bergeser ke kiri; sesudahnya tidak bergeser.
 */
const gulirHalamanKeKanan = async (page: Page) => {
  await expect(page.locator('main table tbody tr').first()).toBeVisible()
  await page.evaluate(() => window.scrollTo({ left: 10_000, top: 0 }))
  await page.waitForTimeout(200)
}

/**
 * Screenshot sebelum/sesudah untuk docs/laporan-perubahan/2026-12-29_tata-letak, server mock (semua flag menyala).
 * Bukan test perilaku: hanya berjalan bila FOTO_TATA_LETAK dan FOTO_TAHAP diisi (lihat playwright.tata-letak.config.ts).
 * Contoh: FOTO_TATA_LETAK=sebelum FOTO_TAHAP=A npx playwright test -c playwright.tata-letak.config.ts foto
 */
const FOTO_MOCK: Foto[] = [
  { id: 'T-01-notifikasi', tahap: 'A', peran: 'ADMIN', url: '/order?scenario=multi_critical', judul: 'Daftar order',
    opsi: { peringatan: PERINGATAN_RAMAI } },
  // dashboard_ramai: peringatan dan status alat dari MSW yang sama (layanan interfacing mati), jadi datanya sejalan.
  { id: 'T-01-alat-lab', tahap: 'A', peran: 'ADMIN', url: '/alat?scenario=dashboard_ramai', judul: 'Alat lab' },
  { id: 'T-02-menu', tahap: 'A', peran: 'ADMIN', url: '/order', judul: 'Daftar order', opsi: { inventory: INVENTORY_RAMAI } },
  { id: 'T-03-nilai-kritis', tahap: 'A', peran: 'ADMIN', url: '/nilai-kritis?scenario=normal', judul: 'Nilai kritis',
    siapkan: gulirHalamanKeKanan },
  { id: 'T-03-perlu-validasi', tahap: 'A', peran: 'ADMIN', url: '/hasil?tahap=validasi&scenario=wa_failed', judul: 'Hasil',
    siapkan: gulirHalamanKeKanan },
]

for (const f of FOTO_MOCK) {
  test(`foto ${f.id}`, async ({ page, context }, info) => {
    test.skip(!fotoAktif(f.tahap), `foto tahap ${f.tahap} tidak diminta`)
    await stubLis(context, f.peran, f.opsi)
    await buka(page, f.url, f.judul)
    await f.siapkan?.(page)
    await foto(page, info, f.id, { fullPage: f.fullPage })
  })
}
