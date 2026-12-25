import type { BrowserContext, Page } from '@playwright/test'
import { API_E2E, expect, test as dasar } from '../pengaman-backend'

/**
 * Stub endpoint LIS lama (sesi, peringatan, kategori, profil) supaya e2e koneksi alat tidak butuh backend.
 *
 * Endpoint alat (`/alat/...`, `/master/alat...`) di mode mock dijawab MSW di service worker dan TIDAK boleh sampai ke
 * sini; bila sampai, dicatat di `bocor` dan dijawab 418 (tidak pernah diteruskan ke backend asli). Saat flag mati
 * (opsi `alatLama`), `/alat/status` dan `/alat/pesan` dijawab di sini dengan data halaman lama. Semua data fiktif.
 * Permintaan yang tetap menuju backend asli menggagalkan test (e2e/pengaman-backend.ts).
 */
export type Peran = 'ANALIS' | 'ADMIN' | 'DOKTER_PK'
const NAMA: Record<Peran, string> = { ANALIS: 'Analis Contoh', ADMIN: 'Admin Contoh', DOKTER_PK: 'dr. Contoh Jaga, Sp.PK' }

const KATEGORI = [
  { id: 1, nama: 'Hematologi', urutan: 1 }, { id: 2, nama: 'Kimia Klinik', urutan: 2 },
  { id: 3, nama: 'Imunoserologi', urutan: 3 }, { id: 4, nama: 'Urinalisa', urutan: 4 },
]
const ALAT = /^\/(alat|master\/alat)(\/|$)/

/** Bentuk lama `GET /alat/status`, waktu tetap, untuk membandingkan halaman flag mati dengan halaman sebelum fitur. */
export const ALAT_LAMA = [
  { id: 1, nama: 'Imunologi 01', merk: 'Contoh IM-100', profil: null, profil_nama: null, protokol: 'ASTM', koneksi: 'TCP_CLIENT',
    host: '192.168.10.21', port: '5000', bidirectional: true, aktif: true, ip_diizinkan: null, status_koneksi: 'TERHUBUNG',
    status_ket: 'Tersambung ke alat 192.168.10.21:5000', status_waktu: '2026-12-24T03:00:00Z', layanan_hidup: true,
    pesan_terakhir: '2026-12-24T02:56:00Z', perlu_tindakan: 0, jumlah_mapping: 12 },
  { id: 2, nama: 'Hematologi 01', merk: 'Contoh HM-50', profil: null, profil_nama: null, protokol: 'ASTM', koneksi: 'TCP_SERVER',
    host: null, port: '5100', bidirectional: true, aktif: true, ip_diizinkan: null, status_koneksi: 'MENUNGGU',
    status_ket: 'Menunggu alat di port 5100', status_waktu: '2026-12-24T03:00:00Z', layanan_hidup: true,
    pesan_terakhir: '2026-12-24T01:25:00Z', perlu_tindakan: 2, jumlah_mapping: 18 },
  { id: 3, nama: 'Kimia 01', merk: 'Contoh KK-200', profil: null, profil_nama: null, protokol: 'HL7', koneksi: 'TCP_CLIENT',
    host: '192.168.10.41', port: '5200', bidirectional: false, aktif: true, ip_diizinkan: null, status_koneksi: 'TERPUTUS',
    status_ket: 'Gagal menyambung ke 192.168.10.41:5200: timeout; dicoba lagi', status_waktu: '2026-12-24T03:00:00Z',
    layanan_hidup: true, pesan_terakhir: null, perlu_tindakan: 0, jumlah_mapping: 0 },
  { id: 4, nama: 'Hematologi 02', merk: 'Contoh HM-10', profil: null, profil_nama: null, protokol: 'ASTM', koneksi: 'TCP_SERVER',
    host: null, port: '5110', bidirectional: false, aktif: false, ip_diizinkan: '192.168.10.32', status_koneksi: 'MATI',
    status_ket: 'Alat dinonaktifkan', status_waktu: '2026-12-24T03:00:00Z', layanan_hidup: true,
    pesan_terakhir: '2026-11-14T03:00:00Z', perlu_tindakan: 0, jumlah_mapping: 13 },
]

export async function stubLis(ctx: BrowserContext, peran: Peran, opsi: { alatLama?: boolean } = {}) {
  const bocor: string[] = []
  await ctx.route(API_E2E, (r) => {
    const url = new URL(r.request().url())
    const p = url.pathname.replace('/api/v1', '')
    if (p === '/auth/saya') {
      return r.fulfill({ json: { id: 7, username: 'contoh', nama: NAMA[peran], peran, wajib_ganti_password: false, alasan_ganti_password: null } })
    }
    if (p === '/hasil/peringatan') {
      return r.fulfill({ json: { kritis_belum_lapor: 0, kritis_terlambat: 0, batas_menit: 30, revisi_belum_disampaikan: 0,
        layanan_alat_mati: false, pesan_alat_perlu_tindakan: 0 } })
    }
    if (p === '/inventory/peringatan') {
      return r.fulfill({ json: { stok_menipis: 0, kedaluwarsa_30_hari: 0, suhu_belum_diisi: 0, pemakaian_tertunda: 0 } })
    }
    // Kategori dan profil sudah ada di backend; MSW sengaja tidak menjawabnya (keputusan tahap 1), jadi di-stub di sini.
    if (p === '/master/kategori') return r.fulfill({ json: KATEGORI })
    if (p === '/alat/profil') return r.fulfill({ json: [] })
    if (opsi.alatLama && p === '/alat/status') return r.fulfill({ json: ALAT_LAMA })
    if (opsi.alatLama && p === '/alat/pesan') return r.fulfill({ json: [] })
    if (ALAT.test(p)) {
      bocor.push(`${r.request().method()} ${p}`)
      return r.fulfill({ status: 418, json: { detail: 'Endpoint alat sampai ke stub e2e (seharusnya dijawab MSW).' } })
    }
    return r.fulfill({ status: 404, json: { detail: 'Tidak di-stub di e2e.' } })
  })
  return { bocor }
}

/** Semua permintaan API halaman (termasuk yang dijawab MSW di service worker), untuk menghitung POST/DELETE tes. */
export function catatApi(page: Page) {
  const daftar: { method: string; path: string }[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/v1/')) daftar.push({ method: r.method(), path: u.pathname.replace('/api/v1', '') })
  })
  return {
    daftar,
    jumlah: (method: string, potongan = '/connection-tests') => daftar.filter((x) => x.method === method && x.path.includes(potongan)).length,
  }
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

/**
 * Layar sempit 390x844. Halaman LIS (di luar /dokter) khusus komputer: kerangka punya lebar minimum 1024px dan
 * bergulir mendatar di layar sempit (AppLayout.vue). Dengan `isMobile: true` Chromium memakai viewport tata letak
 * yang berbeda dari viewport visual untuk halaman selebar itu, sehingga titik klik Playwright meleset ke sel tabel
 * atau panel samping. Jadi di sini jendela peramban biasa yang dipersempit, bukan emulasi perangkat seluler.
 */
export const HP = { viewport: { width: 390, height: 844 } }

/** Buka halaman Alat lab dengan skenario mock dan tunggu daftar alat tampil. */
export async function bukaAlat(page: Page, skenario = 'alat_ok') {
  await page.goto(`/alat?scenario=${skenario}`)
  await expect(page.getByRole('heading', { name: 'Koneksi alat' })).toBeVisible()
  await expect(page.getByRole('rowheader', { name: /Kimia 01/ })).toBeVisible()
}

export const dialog = (page: Page) => page.locator('.dialog-koneksi')
/** Tunggu pop-up berada di tampilan tertentu: berjalan, berhasil, siap, gagal, dibatalkan, galat. */
export async function tampilan(page: Page, t: string, timeout = 20_000) {
  await expect(page.locator(`.dialog-koneksi[data-tampilan="${t}"]`)).toBeVisible({ timeout })
}
export const tombolBaris = (page: Page, teks: 'Hubungkan' | 'Uji koneksi' | 'Ubah', nama: string) =>
  page.getByRole('button', { name: `${teks} ${nama}`, exact: true })
export const baris = (page: Page, nama: string) => page.locator('tbody tr', { has: page.getByRole('rowheader', { name: new RegExp(nama) }) })
