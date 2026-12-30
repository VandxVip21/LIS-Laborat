import type { Page } from '@playwright/test'
import { bagian, bukaDashboard, expect, stubLis, test } from './lis'

/**
 * Tiap skenario mock dashboard (peran ANALIS), di 1440x900 dan 1024x768 (proyek mock-1440 / mock-1024):
 * isi utama tiap bagian sesuai data skenario.
 */
test.beforeEach(async ({ context }) => { await stubLis(context, 'ANALIS') })

const judulItem = (page: Page) => bagian.perlu(page).locator('li.item h3')
const tahap = (page: Page) => bagian.alur(page).locator('ol.alur > li')
const kotak = (page: Page, kunci: string) => bagian.hariIni(page).locator(`[data-kotak="${kunci}"]`)
const barisAlat = (page: Page) => bagian.alat(page).locator('tbody tr')

test('kepala halaman: h1 Dashboard, tanggal lengkap, jam data terakhir; lima h2 bagian', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_ramai')
  await expect(page.locator('.kepala-dashboard .keterangan')).toHaveText(
    /^(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu), \d{1,2} \S+ \d{4}\. Diperbarui otomatis, terakhir pukul \d{2}\.\d{2}\.$/)
  // Di dalam halaman Dashboard saja (pemberitahuan suara kritis-wa di atasnya punya h2 sendiri).
  await expect(page.locator('main .dasbor h2')).toHaveText([
    'Perlu tindakan sekarang', 'Alur sampel, yang belum selesai', 'Hari ini', 'Alat lab', 'Pasien belum selesai',
  ])
})

test('dashboard_ramai: kritis lewat batas, layanan mati, QC; antrean terbanyak di "Hasil belum diisi"', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_ramai')
  await expect(judulItem(page)).toHaveText(['Nilai kritis belum dilaporkan', 'Layanan interfacing tidak berjalan', 'QC hari ini: 2 belum diinput'])
  await expect(bagian.perlu(page).getByRole('link', { name: 'Laporkan sekarang' })).toBeVisible()
  await expect(bagian.perlu(page).getByText('Detail belum tersedia.')).toBeVisible()
  await expect(tahap(page).and(page.locator('.terbanyak'))).toHaveAttribute('data-tahap', 'isi')
  await expect(tahap(page).and(page.locator('.terbanyak'))).toContainText('antrean terbanyak')
  await expect(kotak(page, 'order')).toContainText('48')
  await expect(kotak(page, 'qc')).toContainText('0 dari 2')
  await expect(kotak(page, 'kritis')).toContainText('belum dilaporkan (semua tanggal)')
  await expect(barisAlat(page)).toHaveCount(5)
  await expect(bagian.alat(page).getByText('Layanan mati')).toHaveCount(5)
  await expect(bagian.alat(page).getByRole('link', { name: '1 pesan' })).toBeVisible()
})

test('dashboard_ramai_rinci: rincian kritis dengan no. RM, kritis hari ini, pasien kemarin dari backend', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_ramai_rinci')
  await expect(judulItem(page).first()).toHaveText('Nilai kritis Kalium belum dilaporkan, sudah 42 menit')
  await expect(bagian.perlu(page).getByText('Kalium 6,8 mmol/L, RM 00-12-34, ruang ICU, 42 menit (lewat batas)')).toBeVisible()
  await expect(bagian.perlu(page).getByText('Detail belum tersedia.')).toHaveCount(0)
  await expect(kotak(page, 'kritis')).toContainText('Nilai kritis hari ini')
  await expect(kotak(page, 'kritis')).toContainText('2 sudah dilaporkan, 1 belum')
  await expect(bagian.alur(page).locator('ul.baris-kecil > li').nth(2)).toHaveText(/Pasien order kemarin yang belum selesai\s*2/)
})

test('dashboard_banyak_kritis: tiga kritis digabung satu item; QC peringatan; seri ditandai di tahap paling awal', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_banyak_kritis')
  await expect(judulItem(page)).toHaveText(['3 nilai kritis belum dilaporkan'])
  await expect(bagian.perlu(page).getByText('1 sudah lewat batas lapor 30 menit.')).toBeVisible()
  await expect(kotak(page, 'qc')).toContainText('2 dari 2')
  await expect(kotak(page, 'qc')).toContainText('1 peringatan')
  await expect(tahap(page).and(page.locator('.terbanyak'))).toHaveAttribute('data-tahap', 'isi')
})

test('dashboard_aman: kotak hijau "Tidak ada yang perlu ditindak"; tahap nol pudar', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_aman')
  await expect(bagian.perlu(page).getByText('Tidak ada yang perlu ditindak')).toBeVisible()
  await expect(judulItem(page)).toHaveCount(0)
  await expect(tahap(page).nth(4)).toHaveClass(/kosong/)
  await expect(tahap(page).nth(4)).toContainText('tidak ada antrean')
  await expect(kotak(page, 'qc')).toContainText('Semua lulus')
  await expect(bagian.alat(page).getByText('Terhubung')).toHaveCount(4)
})

test('dashboard_galat_sebagian: /alat/status gagal; tabel tetap dari laporan dengan catatan dan Coba lagi', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_galat_sebagian')
  await expect(judulItem(page)).toHaveText(['Nilai kritis belum dilaporkan', 'Alat Kimia 01 terputus'])
  // /alat/status dicoba ulang sekali setelah 2 detik sebelum dinyatakan gagal.
  await expect(bagian.alat(page).getByText('Data terakhir dan keterangan alat tidak bisa dimuat.')).toBeVisible({ timeout: 15_000 })
  await expect(bagian.alat(page).getByRole('button', { name: 'Coba lagi' })).toBeVisible()
  await expect(barisAlat(page)).toHaveCount(5)
  await expect(bagian.alat(page).getByText('Tidak diketahui')).toHaveCount(5)
  await expect(bagian.alat(page).getByText('Terputus')).toBeVisible()
})

test('dashboard_kosong: semua nol, tanpa tanda terbanyak, belum ada TAT, tanpa alat aktif', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_kosong')
  await expect(bagian.perlu(page).getByText('Tidak ada yang perlu ditindak')).toBeVisible()
  await expect(tahap(page).and(page.locator('.kosong'))).toHaveCount(5)
  await expect(tahap(page).and(page.locator('.terbanyak'))).toHaveCount(0)
  await expect(kotak(page, 'order')).toContainText('Belum ada order hari ini')
  await expect(kotak(page, 'tat')).toContainText('Belum ada hasil')
  await expect(kotak(page, 'tat')).toContainText('menunggu hasil pertama divalidasi')
  await expect(bagian.alat(page).getByText('Belum ada alat lab aktif.')).toBeVisible()
})

test('dashboard_galat: /laporan/dashboard gagal; empat bagian menampilkan pesan dan "Coba lagi"', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_galat')
  // Satu kali coba ulang otomatis (2 detik) sebelum bagian dinyatakan gagal.
  for (const b of [bagian.perlu, bagian.alur, bagian.hariIni, bagian.alat]) {
    await expect(b(page).getByText('Gagal memuat bagian ini.')).toBeVisible({ timeout: 15_000 })
    await expect(b(page).getByRole('button', { name: 'Coba lagi' })).toBeVisible()
  }
  // Belum pernah berhasil dimuat: kepala halaman tidak mengarang jam "terakhir".
  await expect(page.locator('.kepala-dashboard .keterangan')).toHaveText(/Diperbarui otomatis tiap menit\.$/)
  await expect(page.getByRole('heading', { name: 'Pasien belum selesai' })).toBeVisible()
})

test('dashboard_memuat: tiap bagian menampilkan kerangka dan aria-busy', async ({ page }) => {
  await bukaDashboard(page, 'dashboard_memuat')
  for (const b of [bagian.perlu, bagian.alur, bagian.hariIni, bagian.alat]) {
    await expect(b(page)).toHaveAttribute('aria-busy', 'true')
    await expect(b(page).locator('[aria-hidden="true"]').first()).toBeVisible()
  }
  await expect(page.locator('.kepala-dashboard .keterangan')).toHaveText(/Diperbarui otomatis tiap menit\.$/)
})
