import { cegatWaMe, expect, HP, masukOtp, sampaiHasil, simulasikan, stubLis, test, URL_DOKTER } from './lis'

/**
 * (c) Dokter, tahap uji coba (otp_required = false): tautan → hasil langsung → "Setujui lewat WhatsApp" membentuk
 * URL wa.me yang benar (dicegat, tidak dibuka) → simulasi balasan SETUJU → status Disetujui.
 * (c2) Dokter dengan OTP (skenario with_otp): pembuka → OTP salah lalu benar → hasil.
 * (d) Dokter: tautan kedaluwarsa, sudah divalidasi dokter lain, keluar otomatis (jam palsu Playwright).
 * Halaman dokter publik: tanpa sesi LIS (stub /auth/saya menjawab 401).
 */
test.use(HP)
test.beforeEach(async ({ context }) => { await stubLis(context, null) })

const statusDokter = (page: import('@playwright/test').Page) => page.locator('#judul-status')
const labelUjiCoba = (page: import('@playwright/test').Page) => page.locator('[data-mode-uji-coba]')

test('tanpa OTP: hasil langsung tampil, setujui lewat WhatsApp, status Disetujui', async ({ page, context }) => {
  const waMe = await cegatWaMe(context)
  await page.goto(URL_DOKTER('waiting_reply'))

  // Tidak ada layar pembuka maupun OTP: hasil langsung terbuka, dengan label mode uji coba.
  await expect(page.getByRole('heading', { name: 'Balas lewat WhatsApp' })).toBeVisible()
  await expect(labelUjiCoba(page)).toHaveText('Mode uji coba')
  await expect(page.getByRole('button', { name: 'Kirim kode OTP' })).toHaveCount(0)
  await expect(page.getByLabel('Kode OTP')).toHaveCount(0)
  await expect(page.getByText('Pasien Contoh 01')).toBeVisible()
  await expect(page.getByText('Kalium', { exact: true }).first()).toBeVisible()
  await expect(statusDokter(page)).toHaveText('Menunggu balasan Anda')
  await expect(page.locator('[data-kode]')).toHaveText('A7K2')

  // Tombol membentuk tautan wa.me ke nomor LIS dengan teks "SETUJU A7K2 " terisi; tab barunya dicegat.
  const setuju = page.getByRole('link', { name: 'Setujui lewat WhatsApp' })
  const URL_SETUJU = 'https://wa.me/6281100000000?text=SETUJU%20A7K2%20'
  await expect(setuju).toHaveAttribute('href', URL_SETUJU)
  await expect(setuju).toHaveAttribute('target', '_blank')
  await expect(setuju).toHaveAttribute('rel', /noopener/)
  await expect(page.getByRole('link', { name: 'Minta ulang lewat WhatsApp' }))
    .toHaveAttribute('href', 'https://wa.me/6281100000000?text=ULANG%20A7K2%20')
  const [tab] = await Promise.all([page.waitForEvent('popup'), setuju.click()])
  await expect.poll(() => waMe).toEqual([URL_SETUJU])
  await tab.close()
  // Membuka WhatsApp tidak mengubah apa pun: keputusan hanya datang dari balasan.
  await expect(statusDokter(page)).toHaveText('Menunggu balasan Anda')

  await simulasikan(page, 'SETUJU')
  await expect(statusDokter(page)).toHaveText(/^Disetujui pukul \d{2}\.\d{2}$/)
  await expect(page.getByText('Keputusan Anda sudah tercatat. Anda masih bisa menambah catatan.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Setujui lewat WhatsApp' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Tambah catatan' })).toBeVisible()
})

test('dengan OTP (with_otp): pembuka tanpa data pasien, OTP salah lalu benar, tanpa label uji coba', async ({ page }) => {
  await page.goto(URL_DOKTER('with_otp'))

  // Pembuka tanpa data pasien.
  await expect(page.getByRole('heading', { name: 'Permintaan validasi hasil laboratorium' })).toBeVisible()
  await expect(page.getByText('Pasien Contoh 01')).toHaveCount(0)
  await expect(labelUjiCoba(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Kirim kode OTP' }).click()

  await masukOtp(page, '000000')
  await expect(page.getByRole('alert')).toContainText('Kode OTP salah.')
  await expect(page.getByRole('alert')).toContainText('Sisa 2 percobaan.')
  await expect(page.getByLabel('Kode OTP')).toHaveValue('')
  await expect(page.getByText('Pasien Contoh 01')).toHaveCount(0)

  await masukOtp(page)
  await expect(page.getByRole('heading', { name: 'Balas lewat WhatsApp' })).toBeVisible()
  await expect(page.getByText('Pasien Contoh 01')).toBeVisible()
  await expect(statusDokter(page)).toHaveText('Menunggu balasan Anda')
  await expect(labelUjiCoba(page)).toHaveCount(0)
})

test('tautan kedaluwarsa', async ({ page }) => {
  await page.goto(URL_DOKTER('expired'))
  await expect(page.getByRole('heading', { name: 'Tautan sudah kedaluwarsa' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Kirim kode OTP' })).toHaveCount(0)
  await expect(page.getByLabel('Kode OTP')).toHaveCount(0)
})

test('hasil sudah divalidasi dokter lain', async ({ page }) => {
  await page.goto(URL_DOKTER('conflict'))
  await expect(page.getByRole('heading', { name: 'Hasil sudah divalidasi dokter lain' })).toBeVisible()
  await expect(page.getByText(/Diputuskan oleh dr\. Contoh Lain, Sp\.PK pukul \d{2}\.\d{2}\./)).toBeVisible()
  // Tidak ada hasil pasien maupun tombol balasan.
  await expect(page.getByText('Pasien Contoh 01')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Setujui lewat WhatsApp' })).toHaveCount(0)
})

test('keluar otomatis setelah 10 menit tanpa aktivitas (jam palsu)', async ({ page }) => {
  await page.clock.install()
  await sampaiHasil(page, 'waiting_reply')
  const peringatan = page.getByRole('alert').filter({ hasText: 'Tidak ada aktivitas.' })
  await expect(peringatan).toHaveCount(0)

  // Menit ke-9: peringatan dengan hitung mundur dan tombol "Tetap masuk".
  await page.clock.fastForward('09:00')
  await expect(peringatan).toBeVisible()
  await expect(peringatan).toContainText(/keluar otomatis dalam 0:5\d|1:00/)
  await peringatan.getByRole('button', { name: 'Tetap masuk' }).click()
  await expect(peringatan).toHaveCount(0)
  await expect(statusDokter(page)).toHaveText('Menunggu balasan Anda')

  // Tanpa aktivitas lagi: peringatan muncul lagi, lalu keluar.
  await page.clock.fastForward('09:30')
  await expect(peringatan).toBeVisible()
  await page.clock.fastForward('00:31')
  await expect(page.getByRole('heading', { name: 'Anda keluar otomatis' })).toBeVisible()
  await expect(peringatan).toHaveCount(0)
  // Data pasien sudah dibuang dari layar.
  await expect(page.getByText('Pasien Contoh 01')).toHaveCount(0)
  await expect(page.getByText('Kalium')).toHaveCount(0)
  // Tanpa OTP: tidak menyebut kode OTP; "Buka lagi" membuka ulang hasil dari tautan yang sama.
  await expect(page.getByText(/OTP/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Buka lagi' }).click()
  await expect(page.getByRole('heading', { name: 'Balas lewat WhatsApp' })).toBeVisible()
})
