import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { BrowserContext, Locator, Page, TestInfo } from '@playwright/test'
import { API_E2E, expect, test as dasar } from '../pengaman-backend'

/**
 * Bantuan e2e tata letak (audit QA 27-12-2026). Semua data fiktif, tanpa nama pasien sungguhan.
 *
 * Endpoint fitur baru (nilai kritis, validasi WA, koneksi alat, dashboard) di server mock dijawab MSW di service
 * worker. Endpoint LIS lama dijawab di sini: sesi, peringatan (bisa diatur per test), dan isi halaman lewat `data`.
 * GET lain dijawab daftar kosong supaya halaman tampil kosong, bukan gagal. Selain GET dijawab 404 dan dicatat.
 * Permintaan yang tetap menuju backend asli menggagalkan test (e2e/pengaman-backend.ts).
 */
export type Peran = 'ADMIN' | 'ANALIS' | 'DOKTER_PK'
const NAMA: Record<Peran, string> = { ADMIN: 'Admin Contoh', ANALIS: 'Analis Contoh', DOKTER_PK: 'dr. Contoh Jaga, Sp.PK' }

export interface Peringatan {
  kritis_belum_lapor: number; kritis_terlambat: number; batas_menit: number; revisi_belum_disampaikan: number
  pesan_alat_perlu_tindakan: number; layanan_alat_mati: boolean
}
export const PERINGATAN_KOSONG: Peringatan = {
  kritis_belum_lapor: 0, kritis_terlambat: 0, batas_menit: 30, revisi_belum_disampaikan: 0, pesan_alat_perlu_tindakan: 0,
  layanan_alat_mati: false,
}
/** Keempat butir banner AppLayout sekaligus: keadaan paling ramai. */
export const PERINGATAN_RAMAI: Peringatan = {
  kritis_belum_lapor: 2, kritis_terlambat: 2, batas_menit: 30, revisi_belum_disampaikan: 3, pesan_alat_perlu_tindakan: 4,
  layanan_alat_mati: true,
}
/** Kalimat lengkap banner lama untuk PERINGATAN_RAMAI, per jenis isi. */
export const KALIMAT_RAMAI: Record<string, string> = {
  kritis_terlambat: '2 nilai kritis belum dilaporkan lebih dari 30 menit',
  revisi_belum_disampaikan: '3 koreksi hasil belum disampaikan ke pengirim',
  layanan_alat_mati: 'Layanan alat tidak berjalan: hasil dari analyzer tidak masuk ke LIS',
  pesan_alat_perlu_tindakan: '4 pesan dari alat perlu ditindaklanjuti',
}
/** `GET /alat/status` (bentuk lama) yang sejalan dengan PERINGATAN_RAMAI: layanan mati, 4 pesan perlu tindakan. */
export const ALAT_LAYANAN_MATI = [
  { id: 1, nama: 'Kimia 01', merk: 'Contoh KK-200', profil: null, profil_nama: null, protokol: 'ASTM', koneksi: 'TCP_CLIENT',
    host: '192.168.10.41', port: '5200', bidirectional: false, aktif: true, ip_diizinkan: null, status_koneksi: 'TERPUTUS',
    status_ket: 'Layanan interfacing tidak berjalan', status_waktu: '2026-12-29T01:00:00Z', layanan_hidup: false,
    pesan_terakhir: '2026-12-29T00:40:00Z', perlu_tindakan: 4, jumlah_mapping: 12 },
]
export const INVENTORY_KOSONG ={ stok_menipis: 0, kedaluwarsa_30_hari: 0, suhu_belum_diisi: 0, pemakaian_tertunda: 0 }
/** Lencana Inventory 36, seperti di audit. */
export const INVENTORY_RAMAI = { stok_menipis: 9, kedaluwarsa_30_hari: 12, suhu_belum_diisi: 3, pemakaian_tertunda: 12 }

export interface OpsiStub {
  peringatan?: Peringatan
  inventory?: typeof INVENTORY_KOSONG
  /** Jawaban GET per path (tanpa /api/v1, tanpa query), mis. `{ '/master/pemeriksaan': [...] }`. */
  data?: Record<string, unknown>
}

export async function stubLis(ctx: BrowserContext, peran: Peran, opsi: OpsiStub = {}) {
  const ditolak: string[] = []
  await ctx.route(API_E2E, (r) => {
    const p = new URL(r.request().url()).pathname.replace('/api/v1', '')
    const get = r.request().method() === 'GET'
    if (p === '/auth/saya') {
      return r.fulfill({ json: { id: 7, username: 'contoh', nama: NAMA[peran], peran, wajib_ganti_password: false, alasan_ganti_password: null } })
    }
    if (p === '/hasil/peringatan') return r.fulfill({ json: opsi.peringatan ?? PERINGATAN_KOSONG })
    if (p === '/inventory/peringatan') return r.fulfill({ json: opsi.inventory ?? INVENTORY_KOSONG })
    if (get && opsi.data && p in opsi.data) return r.fulfill({ json: opsi.data[p] })
    if (get) return r.fulfill({ json: [] })
    ditolak.push(`${r.request().method()} ${p}`)
    return r.fulfill({ status: 404, json: { detail: 'Tidak di-stub di e2e.' } })
  })
  return { ditolak }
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

export const jalur = (page: Page) => page.locator('main .eskalasi')
export const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu utama' })

/** Lebar dokumen dibanding lebar jendela: dokumen tidak boleh lebih lebar dari layar (T-03, T-07). */
export async function lebarDokumen(page: Page) {
  return page.evaluate(() => ({ dokumen: document.documentElement.scrollWidth, layar: window.innerWidth }))
}

/** Kotak elemen relatif ke kotak wadahnya, untuk memeriksa "terlihat utuh di dalam wadah yang bisa digulir". */
export async function didalam(el: Locator, wadah: Locator) {
  const a = (await el.boundingBox())!
  const b = (await wadah.boundingBox())!
  return a.y >= b.y - 0.5 && a.y + a.height <= b.y + b.height + 0.5 && a.x >= b.x - 0.5 && a.x + a.width <= b.x + b.width + 0.5
}

/** Buka halaman, tunggu judulnya, lalu tunggu font dan beri waktu query latar (peringatan, lencana) selesai. */
export async function buka(page: Page, url: string, judul: string | RegExp) {
  await page.goto(url)
  await expect(page.getByRole('heading', { name: judul, level: 1 })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600)
}

/** Folder screenshot laporan perubahan (di luar folder frontend). */
export const FOLDER_FOTO = fileURLToPath(new URL('../../../docs/laporan-perubahan/2026-12-29_tata-letak/screenshot/', import.meta.url))

/**
 * Foto sebelum/sesudah untuk laporan: `<id>-<lebar>-<sebelum|sesudah>.jpg`. Hanya berjalan bila FOTO_TATA_LETAK
 * diisi dan FOTO_TAHAP memuat huruf tahap foto ini. JPEG kualitas 80 langsung dari Playwright (tanpa kode ulang).
 */
export const FOTO = process.env.FOTO_TATA_LETAK as 'sebelum' | 'sesudah' | undefined
/** Satu foto laporan: halaman, peran, data stub, dan langkah sebelum dipotret (mis. membuka dialog). */
export interface Foto {
  id: string
  tahap: string
  peran: Peran
  url: string
  judul: string | RegExp
  opsi?: OpsiStub
  siapkan?: (page: Page) => Promise<void>
  fullPage?: boolean
}
export function fotoAktif(tahap: string) {
  return !!FOTO && (process.env.FOTO_TAHAP ?? '').toUpperCase().includes(tahap)
}
export async function foto(page: Page, info: TestInfo, id: string, opsi: { fullPage?: boolean; clip?: Locator } = {}) {
  mkdirSync(FOLDER_FOTO, { recursive: true })
  const lebar = page.viewportSize()!.width
  const path = `${FOLDER_FOTO}${id}-${lebar}-${FOTO}.jpg`
  if (opsi.clip) await opsi.clip.screenshot({ path, type: 'jpeg', quality: 80, animations: 'disabled', caret: 'hide' })
  else await page.screenshot({ path, type: 'jpeg', quality: 80, fullPage: opsi.fullPage, animations: 'disabled', caret: 'hide' })
  await info.attach(`${id}-${lebar}-${FOTO}`, { path, contentType: 'image/jpeg' })
}
