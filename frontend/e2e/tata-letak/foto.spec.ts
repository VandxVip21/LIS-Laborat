import type { Page } from '@playwright/test'
import {
  buka, DATA_INVENTORY, DATA_MASTER, DATA_QC, expect, foto, fotoAktif, INVENTORY_RAMAI, PENGGUNA_TERKUNCI, PERINGATAN_RAMAI,
  stubLis, test, TULIS_DITOLAK, type Foto,
} from './lis'

/** T-04: buka dialog Tambah, tunggu animasinya selesai. Dengan `simpan`: tekan Simpan (ditolak backend) lebih dulu. */
const bukaDialog = (tombol: string, simpan = false) => async (page: Page) => {
  await page.getByRole('button', { name: tombol }).click()
  const kartu = page.locator('.n-modal-container .n-card')
  await expect(kartu).toBeVisible()
  await page.waitForTimeout(400)
  if (!simpan) return
  await kartu.getByRole('button', { name: 'Simpan', exact: true }).click()
  await expect(kartu.getByRole('alert')).toBeVisible()
  await page.waitForTimeout(200)
}
const tungguBaris = async (page: Page) => { await expect(page.locator('main .n-data-table tbody tr').first()).toBeVisible() }
/** Tunggu baris pertama tabel biasa di dalam wadah, lalu beri waktu grafik (ResizeObserver) menyesuaikan lebar. */
const tungguBaris2 = async (page: Page, wadah: string) => {
  await expect(page.locator(`${wadah} tbody tr`).first()).toBeVisible()
  await page.waitForTimeout(300)
}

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

  { id: 'T-04-dialog-pemeriksaan', tahap: 'B', peran: 'ADMIN', url: '/master/pemeriksaan', judul: 'Master data',
    opsi: { data: DATA_MASTER }, siapkan: bukaDialog('Tambah pemeriksaan') },
  { id: 'T-04-galat-pemeriksaan', tahap: 'B', peran: 'ADMIN', url: '/master/pemeriksaan', judul: 'Master data',
    opsi: { data: DATA_MASTER, tulis: TULIS_DITOLAK }, siapkan: bukaDialog('Tambah pemeriksaan', true) },
  { id: 'T-04-dialog-barang', tahap: 'B', peran: 'ADMIN', url: '/inventory/master', judul: 'Inventory lab',
    opsi: { data: DATA_MASTER }, siapkan: bukaDialog('Tambah barang') },
  { id: 'T-05-master-pemeriksaan', tahap: 'B', peran: 'ADMIN', url: '/master/pemeriksaan', judul: 'Master data',
    opsi: { data: DATA_MASTER }, siapkan: tungguBaris },
  { id: 'T-05-master-alat', tahap: 'B', peran: 'ADMIN', url: '/master/alat', judul: 'Master data',
    opsi: { data: DATA_MASTER }, siapkan: tungguBaris },
  { id: 'T-05-barang', tahap: 'B', peran: 'ADMIN', url: '/inventory/master', judul: 'Inventory lab',
    opsi: { data: DATA_MASTER }, siapkan: tungguBaris },
  { id: 'T-06-pengguna', tahap: 'B', peran: 'ADMIN', url: '/users', judul: 'Pengguna',
    opsi: { data: { ...DATA_MASTER, '/users': PENGGUNA_TERKUNCI } }, siapkan: tungguBaris },

  { id: 'T-07-qc', tahap: 'C', peran: 'ADMIN', url: '/qc', judul: 'QC harian', opsi: { data: DATA_QC }, fullPage: true,
    siapkan: async (page) => { await expect(page.locator('.panel.rinci svg')).toBeVisible(); await tungguBaris2(page, '.panel.rinci') } },
  { id: 'T-08-ringkasan', tahap: 'C', peran: 'ADMIN', url: '/inventory', judul: 'Inventory lab', opsi: { data: DATA_INVENTORY },
    fullPage: true, siapkan: async (page) => { await tungguBaris2(page, '.dua-kolom') } },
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
