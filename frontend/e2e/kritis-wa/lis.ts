import type { BrowserContext, Page } from '@playwright/test'
import { API_E2E, expect, test as dasar } from '../pengaman-backend'

/**
 * Stub endpoint LIS lama (sesi, peringatan, daftar hasil) supaya e2e tidak butuh backend. Endpoint fitur ini
 * (/critical-cases, /validation-*, /__mock) TIDAK disentuh: di mode mock dijawab MSW, saat flag mati tidak boleh
 * dipanggil sama sekali. Semua data fiktif. Permintaan yang tetap menuju backend asli menggagalkan test
 * (e2e/pengaman-backend.ts).
 */
const STUB_LAMA = new RegExp(API_E2E.source + String.raw`(auth\/saya|hasil\/peringatan|inventory\/peringatan|hasil\/daftar|order(\?|$))`)
export type Peran = 'ANALIS' | 'KOORDINATOR' | 'ADMIN' | 'DOKTER_PK'
const NAMA: Record<Peran, string> = {
  ANALIS: 'Analis Contoh', KOORDINATOR: 'Koordinator Contoh', ADMIN: 'Admin Contoh', DOKTER_PK: 'dr. Contoh Jaga, Sp.PK',
}
export const FITUR = /\/api\/v1\/(critical-cases|validation-|__mock)/

export async function stubLis(ctx: BrowserContext, peran: Peran | null) {
  // Sisa endpoint LIS lama yang tidak dirinci di bawah: jawaban kosong, bukan diteruskan ke backend.
  await ctx.route(API_E2E, (r) => {
    if (FITUR.test(r.request().url())) return r.fallback()
    return r.fulfill({ status: 404, json: { detail: 'Tidak di-stub di e2e.' } })
  })
  await ctx.route(STUB_LAMA, (r) => {
    const p = new URL(r.request().url()).pathname
    if (p.endsWith('/auth/saya')) {
      return peran
        ? r.fulfill({ json: { id: 7, username: 'contoh', nama: NAMA[peran], peran, wajib_ganti_password: false, alasan_ganti_password: null } })
        : r.fulfill({ status: 401, json: { detail: 'Belum masuk.' } })
    }
    if (p.endsWith('/hasil/peringatan')) {
      return r.fulfill({ json: { kritis_belum_lapor: 0, kritis_terlambat: 0, batas_menit: 30, revisi_belum_disampaikan: 0,
        layanan_alat_mati: false, pesan_alat_perlu_tindakan: 0 } })
    }
    if (p.endsWith('/inventory/peringatan')) {
      return r.fulfill({ json: { stok_menipis: 0, kedaluwarsa_30_hari: 0, suhu_belum_diisi: 0, pemakaian_tertunda: 0 } })
    }
    return r.fulfill({ json: [] })
  })
}

/** Tab wa.me dicegat dan tidak pernah dibuka; URL-nya dicatat untuk diperiksa. */
export async function cegatWaMe(ctx: BrowserContext) {
  const waMe: string[] = []
  await ctx.route(/^https:\/\/wa\.me\//, (r) => { waMe.push(r.request().url()); return r.abort() })
  return waMe
}

/** Test dengan pemeriksa galat halaman: setiap pageerror menggagalkan test. */
export const test = dasar.extend<{ galatHalaman: string[] }>({
  galatHalaman: [async ({ page }, pakai) => {
    const galat: string[] = []
    page.on('pageerror', (e) => galat.push(e.message))
    await pakai(galat)
    expect(galat, 'galat JavaScript di halaman').toEqual([])
  }, { auto: true }],
})
export { expect }

/** Halaman dokter dibuka dari HP. */
export const HP = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

export const URL_DOKTER = (skenario: string) => `/validasi/tautan-contoh?scenario=${skenario}`
export const OTP_BENAR = '123456'

export async function masukOtp(page: Page, kode = OTP_BENAR) {
  await page.getByLabel('Kode OTP').fill(kode)
  await page.getByRole('button', { name: 'Verifikasi', exact: true }).click()
}

/** Bawaan tahap uji coba (otp_required = false): tautan dicek → hasil langsung terbuka. */
export async function sampaiHasil(page: Page, skenario: string) {
  await page.goto(URL_DOKTER(skenario))
  await expect(page.getByRole('heading', { name: 'Balas lewat WhatsApp' })).toBeVisible()
}

/** otp_required = true (skenario with_otp): pembuka → kirim OTP → isi kode benar → hasil terbuka. */
export async function sampaiHasilDenganOtp(page: Page, skenario = 'with_otp') {
  await page.goto(URL_DOKTER(skenario))
  await page.getByRole('button', { name: 'Kirim kode OTP' }).click()
  await masukOtp(page)
  await expect(page.getByRole('heading', { name: 'Balas lewat WhatsApp' })).toBeVisible()
}

/** Kotak demo (hanya mode mock): kirim satu balasan simulasi. */
export async function simulasikan(page: Page, opsi: string) {
  const demo = page.locator('details.demo-mock')
  if (!(await demo.evaluate((d) => (d as HTMLDetailsElement).open))) await demo.locator('summary').click()
  await demo.getByRole('button', { name: opsi, exact: true }).click()
}
