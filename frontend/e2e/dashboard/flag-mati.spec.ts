import type { BrowserContext, Page } from '@playwright/test'
import { API_E2E } from '../pengaman-backend'
import { catatApi, expect, test } from './lis'

/**
 * Semua flag mati (server 5199, mode development, seperti build biasa): halaman Dashboard dan sidebar harus tampil
 * persis seperti SEBELUM fitur dashboard baru, tanpa permintaan endpoint baru (termasuk /alat/status dari AppLayout).
 *
 * Pembanding: docs/screenshots/dashboard/25-flag-mati-tata-letak-analis-1440.png dan
 * 26-flag-mati-tata-letak-analis-1024.png, dengan data dan jam yang sama.
 *
 * Riwayat pembanding:
 * - 23–24 dibuat dari kode commit sebelum fitur ini (4fd8d87). Disimpan sebagai arsip, tidak dipakai lagi.
 * - 25–26 (29-12-2026, fix/tata-letak): audit tata letak T-01 mengganti banner global menjadi satu jalur chip dan
 *   T-02 memadatkan menu samping di layar setinggi 800 px ke bawah, untuk semua pengguna (juga tanpa flag). Jadi
 *   halaman lama memang berubah. Sebelum dibuat ulang, selisihnya terhadap 23–24 diperiksa: hanya jalur notifikasi
 *   (1440 dan 1024) dan jarak antarmenu (1024); isi Dashboard sama, hanya bergeser naik.
 *
 * Membuat ulang pembanding (hanya bila halaman lama memang berubah), dari kode yang sedang diuji:
 *   REFERENSI_LAMA=http://localhost:5199 npx playwright test -c playwright.dashboard.config.ts -g "pembanding"
 * (5199 = server tanpa flag yang dinyalakan config ini). Untuk membuat dari kode lama: git archive commit lama ke
 * folder lain, tautkan node_modules, jalankan `npx vite --port 5196 --strictPort --bypass-lock` di sana, lalu isi
 * REFERENSI_LAMA=http://localhost:5196. Lalu kompres lossless (oxipng). Test perbandingan sendiri tidak pernah
 * menulis screenshot (updateSnapshots: 'none' di config).
 */
const JAM = new Date('2026-12-24T08:05:00+07:00')
const PEMBANDING: Record<number, string> = {
  1440: '25-flag-mati-tata-letak-analis-1440.png', 1024: '26-flag-mati-tata-letak-analis-1024.png',
}
/** Endpoint yang dipanggil halaman Dashboard dan AppLayout lama untuk peran ANALIS. */
const ENDPOINT_LAMA = ['/auth/saya', '/hasil/peringatan', '/inventory/peringatan', '/laporan/dashboard', '/order']

/** Bentuk lama GET /laporan/dashboard, nilai tetap. Data fiktif. */
const LAPORAN_LAMA = {
  tanggal: '2026-12-24',
  order: { total: 48, cito: 6, batal: 1 },
  antrean: { sampling: 4, penerimaan: 7, isi: 12, verifikasi: 5, validasi: 3 },
  kritis: { belum_lapor: 1, terlambat: 1, batas_menit: 30 },
  revisi_belum_disampaikan: 1,
  tat: { jumlah: 18, median_menit: 74 },
  qc: { material: 2, diterima: 0, peringatan: 0, ditolak: 0, belum: 2 },
  alat: [
    { id: 101, nama: 'Imunologi 01', status_koneksi: 'TERHUBUNG', hidup: true, perlu_tindakan: 0 },
    { id: 102, nama: 'Hematologi 01', status_koneksi: 'MENUNGGU', hidup: true, perlu_tindakan: 0 },
    { id: 103, nama: 'Kimia 01', status_koneksi: 'TERPUTUS', hidup: true, perlu_tindakan: 0 },
    { id: 104, nama: 'Urinalisa 01', status_koneksi: 'TERHUBUNG', hidup: true, perlu_tindakan: 1 },
  ],
  layanan_alat_mati: false,
  tolak: 2,
}
const PERINGATAN = {
  kritis_belum_lapor: 1, kritis_terlambat: 1, batas_menit: 30, revisi_belum_disampaikan: 1,
  layanan_alat_mati: false, pesan_alat_perlu_tindakan: 1,
}

async function stubLama(ctx: BrowserContext) {
  await ctx.route(API_E2E, (r) => {
    const p = new URL(r.request().url()).pathname.replace('/api/v1', '')
    if (p === '/auth/saya') {
      return r.fulfill({ json: { id: 7, username: 'contoh', nama: 'Analis Contoh', peran: 'ANALIS', wajib_ganti_password: false, alasan_ganti_password: null } })
    }
    if (p === '/hasil/peringatan') return r.fulfill({ json: PERINGATAN })
    if (p === '/inventory/peringatan') return r.fulfill({ json: { stok_menipis: 0, kedaluwarsa_30_hari: 0, suhu_belum_diisi: 0, pemakaian_tertunda: 0 } })
    if (p === '/laporan/dashboard') return r.fulfill({ json: LAPORAN_LAMA })
    if (p === '/order') return r.fulfill({ json: [] })
    return r.fulfill({ status: 404, json: { detail: 'Tidak di-stub di e2e.' } })
  })
}

async function bukaHalamanLama(page: Page, url: string) {
  await page.clock.setFixedTime(JAM)
  await page.goto(url)
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Keadaan lab hari ini/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Pasien belum selesai' })).toBeVisible()
  await expect(page.locator('main .eskalasi')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
}

test('pembanding: screenshot halaman lama (dibuat hanya bila REFERENSI_LAMA diisi)', async ({ page, context }, info) => {
  test.skip(!process.env.REFERENSI_LAMA, 'REFERENSI_LAMA tidak diisi: pembanding yang ada dipakai apa adanya')
  await stubLama(context)
  await bukaHalamanLama(page, `${process.env.REFERENSI_LAMA}/dashboard`)
  const lebar = page.viewportSize()!.width
  await page.screenshot({ path: info.snapshotPath(PEMBANDING[lebar]), fullPage: true, animations: 'disabled', caret: 'hide' })
})

test('flag mati: Dashboard dan sidebar sama persis dengan versi sebelum fitur, tanpa endpoint baru', async ({ page, context }) => {
  await stubLama(context)
  const api = catatApi(page)
  await bukaHalamanLama(page, '/dashboard')
  await expect(page.getByRole('heading', { name: 'Perlu tindakan sekarang' })).toHaveCount(0)
  await expect(page).toHaveScreenshot(PEMBANDING[page.viewportSize()!.width], { fullPage: true })
  // Beri waktu query AppLayout (lencana, peringatan) berjalan sebelum daftar permintaan diperiksa.
  await page.waitForTimeout(1500)
  expect([...new Set(api.daftar)].filter((p) => !ENDPOINT_LAMA.includes(p)), 'endpoint di luar versi lama').toEqual([])
  expect(api.jumlah('/alat/status'), 'AppLayout tidak meminta /alat/status saat flag mati').toBe(0)
  expect(api.jumlah('/qc/material')).toBe(0)
})
