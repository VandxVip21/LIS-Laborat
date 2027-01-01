import type { Browser, BrowserContext, Page } from '@playwright/test'
import { API_E2E, expect, test as dasar } from '../pengaman-backend'

/**
 * Bantuan e2e Dashboard baru. Semua data fiktif, tanpa nama pasien.
 *
 * Mode mock: `/laporan/dashboard`, `/qc/material`, `/hasil/peringatan`, dan `/alat/status` dijawab MSW di service
 * worker (skenario `dashboard_*`). Yang di-stub di sini hanya endpoint LIS lama yang tidak ditiru MSW: sesi,
 * peringatan inventory, kategori, profil alat, dan `/order` (panel "Pasien belum selesai", dibuat kosong).
 * Permintaan `/api/v1/` lain yang sampai ke sini dijawab 404. Permintaan yang tetap menuju backend asli menggagalkan
 * test (e2e/pengaman-backend.ts).
 */
export type Peran = 'ADMIN' | 'ANALIS' | 'DOKTER_PK' | 'KOORDINATOR' | 'SAMPLING' | 'KASIR'
const NAMA: Record<Peran, string> = {
  ADMIN: 'Admin Contoh', ANALIS: 'Analis Contoh', DOKTER_PK: 'dr. Contoh Jaga, Sp.PK', KOORDINATOR: 'Koordinator Contoh',
  SAMPLING: 'Petugas Sampling Contoh', KASIR: 'Kasir Contoh',
}
export const MOCK = 'http://localhost:5197'
export const SKENARIO = ['dashboard_ramai', 'dashboard_ramai_rinci', 'dashboard_banyak_kritis', 'dashboard_aman',
  'dashboard_galat_sebagian', 'dashboard_kosong'] as const
export type Skenario = (typeof SKENARIO)[number] | 'dashboard_galat' | 'dashboard_memuat'

/** Endpoint yang ditambahkan fitur dashboard (dipanggil dashboard baru atau lencana menu AppLayout). */
export const ENDPOINT_DASHBOARD = ['/laporan/dashboard', '/qc/material', '/alat/status']

/** Jawaban stub untuk endpoint LIS lama, atau null bila tidak di-stub. */
export function jawabanStub(p: string, peran: Peran) {
  if (p === '/auth/saya') {
    return { json: { id: 7, username: 'contoh', nama: NAMA[peran], peran, wajib_ganti_password: false, alasan_ganti_password: null } }
  }
  if (p === '/inventory/peringatan') {
    return { json: { stok_menipis: 0, kedaluwarsa_30_hari: 0, suhu_belum_diisi: 0, pemakaian_tertunda: 0 } }
  }
  if (p === '/master/kategori' || p === '/alat/profil' || p === '/order') return { json: [] }
  return null
}

/**
 * `lainKosong`: GET lain dijawab daftar kosong, untuk test yang berpindah ke halaman tujuan (Sampling, QC, Hasil, ...),
 * supaya halaman itu tampil kosong dan tidak gagal karena endpoint-nya tidak di-stub.
 */
export async function stubLis(ctx: BrowserContext, peran: Peran, opsi: { lainKosong?: boolean } = {}) {
  const tidakDistub: string[] = []
  await ctx.route(API_E2E, (r) => {
    const p = new URL(r.request().url()).pathname.replace('/api/v1', '')
    const s = jawabanStub(p, peran)
    if (s) return r.fulfill(s)
    tidakDistub.push(`${r.request().method()} ${p}`)
    if (opsi.lainKosong && r.request().method() === 'GET') return r.fulfill({ json: [] })
    return r.fulfill({ status: 404, json: { detail: 'Tidak di-stub di e2e.' } })
  })
  return { tidakDistub }
}

/**
 * Untuk server tanpa MSW (kritis-wa-mati): buka halaman mode mock dengan skenario yang sama sebagai "sumber data",
 * lalu setiap permintaan API halaman uji yang bukan stub dijawab dengan hasil fetch dari halaman sumber itu.
 * Jadi datanya persis data MSW, tanpa menyalin isinya ke test.
 *
 * `tutup()` menutup konteks uji lebih dulu, baru konteks sumber. Halaman uji sengaja tidak ditutup sendiri-sendiri:
 * Playwright meneruskan permintaan yang masih tertahan di rute halaman yang ditutup ke jaringan (jadi ke proxy Vite
 * dan backend), melewati semua rute termasuk pengaman. Bila meneruskan gagal selama test berjalan, test gagal dengan
 * URL-nya (tidak dijawab diam-diam).
 */
export async function teruskanKeMock(browser: Browser, ctx: BrowserContext, peran: Peran, skenario: Skenario) {
  const ctxSumber = await browser.newContext()
  await stubLis(ctxSumber, peran)
  const sumber = await ctxSumber.newPage()
  await sumber.goto(`${MOCK}/dashboard?scenario=${skenario}`)
  await expect(sumber.getByRole('heading', { name: 'Perlu tindakan sekarang' })).toBeVisible()
  let ditutup = false
  ctx.once('close', () => { ditutup = true })
  await ctx.route(API_E2E, async (r) => {
    const url = new URL(r.request().url())
    const s = jawabanStub(url.pathname.replace('/api/v1', ''), peran)
    if (s) return r.fulfill(s).catch(() => {})
    let j: { status: number; body: string; tipe: string }
    try {
      j = await sumber.evaluate(async ([u, method]) => {
        const res = await fetch(u, { method })
        return { status: res.status, body: await res.text(), tipe: res.headers.get('content-type') ?? 'application/json' }
      }, [url.pathname + url.search, r.request().method()] as const)
    } catch (e) {
      await r.abort('failed').catch(() => {})
      // Konteks uji sudah ditutup oleh tutup(): permintaannya ikut batal, tidak ada yang perlu dilaporkan.
      if (ditutup) return
      throw new Error(`Gagal meneruskan ${r.request().method()} ${url.href} ke halaman mock: ${(e as Error).message}`)
    }
    await r.fulfill({ status: j.status, body: j.body, contentType: j.tipe }).catch(() => {})
  })
  return {
    tutup: async () => {
      ditutup = true
      await ctx.close()
      await ctxSumber.close()
    },
  }
}

/** Semua permintaan API halaman, termasuk yang dijawab MSW di service worker. */
export function catatApi(page: Page) {
  const daftar: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/v1/')) daftar.push(u.pathname.replace('/api/v1', ''))
  })
  return { daftar, jumlah: (p: string) => daftar.filter((x) => x === p).length }
}

/**
 * Test dengan pemeriksa galat halaman: setiap pageerror selama berada di halaman Dashboard menggagalkan test.
 * Galat di halaman tujuan tautan (halaman lama, data e2e kosong) dicatat terpisah dan tidak dinilai di sini.
 */
export const test = dasar.extend<{ galatHalaman: string[] }>({
  galatHalaman: [async ({ page }, pakai) => {
    const galat: string[] = []
    page.on('pageerror', (e) => {
      if (new URL(page.url()).pathname === '/dashboard') galat.push(e.message)
    })
    await pakai(galat)
    expect(galat, 'galat JavaScript di halaman Dashboard').toEqual([])
  }, { auto: true }],
})
export { expect }

export const bagian = {
  perlu: (page: Page) => page.locator('section[aria-labelledby="judul-perlu-tindakan"]'),
  alur: (page: Page) => page.locator('section[aria-labelledby="judul-alur"]'),
  hariIni: (page: Page) => page.locator('section[aria-labelledby="judul-hari-ini"]'),
  alat: (page: Page) => page.locator('section[aria-labelledby="judul-alat-lab"]'),
  banner: (page: Page) => page.locator('main .eskalasi'),
}

/** Buka Dashboard dengan skenario mock dan tunggu bagian "Perlu tindakan" selesai dimuat (berhasil atau gagal). */
export async function bukaDashboard(page: Page, skenario: Skenario, jalur = '/dashboard') {
  await page.goto(`${jalur}?scenario=${skenario}`)
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()
  if (skenario !== 'dashboard_memuat') await expect(bagian.perlu(page)).toHaveAttribute('aria-busy', 'false')
}
