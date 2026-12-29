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
  /** Jawaban semua permintaan selain GET (mis. galat 422 saat Simpan). Tanpa ini: 404. Tetap dicatat di `ditolak`. */
  tulis?: { status: number; json: unknown }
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
    if (opsi.tulis) return r.fulfill(opsi.tulis)
    return r.fulfill({ status: 404, json: { detail: 'Tidak di-stub di e2e.' } })
  })
  return { ditolak }
}

/*
 * Data Tahap B (T-04 sampai T-06): master pemeriksaan, alat, barang inventory, dan pengguna. Fiktif; nama dibuat
 * sepanjang nama sungguhan di lab supaya pemotongan dan pelipatan terlihat.
 */
export const KATEGORI_PEMERIKSAAN = [{ id: 1, nama: 'Hematologi' }, { id: 2, nama: 'Kimia klinik' }, { id: 3, nama: 'Imunologi dan serologi' }]
export const SPESIMEN_TIPE = [{ id: 1, kode: 'EDTA', nama: 'Darah EDTA' }, { id: 2, kode: 'SERUM', nama: 'Serum' }]
const pemeriksaan = (id: number, kode: string, nama: string, kategori: string, ubah: Record<string, unknown> = {}) => ({
  id, kode, nama, kategori_id: 1, kategori_nama: kategori, spesimen_tipe_id: 1, tipe_hasil: 'NUMERIK', satuan: 'mg/dL',
  loinc_code: '2093-3', is_panel: false, is_orderable: true, aktif: true, ...ubah,
})
export const MASTER_PEMERIKSAAN = [
  pemeriksaan(1, 'HGB', 'Hemoglobin', 'Hematologi', { satuan: 'g/dL', loinc_code: '718-7' }),
  pemeriksaan(2, 'DL', 'Darah lengkap (hematologi rutin 18 parameter)', 'Hematologi', { is_panel: true, satuan: null, loinc_code: null }),
  pemeriksaan(3, 'HDL', 'Kolesterol HDL (high density lipoprotein)', 'Kimia klinik'),
  pemeriksaan(4, 'GDP', 'Glukosa darah puasa', 'Kimia klinik'),
  pemeriksaan(5, 'HBSAG', 'HBsAg kualitatif (rapid imunokromatografi)', 'Imunologi dan serologi',
    { tipe_hasil: 'PILIHAN', satuan: null, loinc_code: '5196-1' }),
  pemeriksaan(6, 'LDL', 'Kolesterol LDL direk', 'Kimia klinik', { aktif: false }),
]
export const PROFIL_ALAT = [{ kode: 'contoh_im100', nama: 'Contoh IM-100', protokol: 'ASTM' }]
export const KATEGORI_INVENTORY = [
  { id: 1, kode: 'REAGEN', nama: 'Reagen', wajib_coa: true }, { id: 2, kode: 'KONTROL', nama: 'Kontrol', wajib_coa: true },
  { id: 3, kode: 'BMHP', nama: 'Bahan medis habis pakai', wajib_coa: false },
]
const barang = (id: number, kode: string, nama: string, kategori_id: number, ubah: Record<string, unknown> = {}) => ({
  id, kode, nama, kategori_id, merk: 'Contoh', alat_id: null, supplier_utama_id: null, is_kso: false, satuan_beli: 'kit',
  satuan_pakai: 'tes', isi_per_satuan_beli: '400', stabilitas_buka_hari: 30, suhu_simpan: 'DINGIN', perlu_lot: true,
  stok_minimum: '200', lead_time_hari: 7, harga_terakhir: '1250000', barcode: null, aktif: true, ...ubah,
})
export const MASTER_BARANG = [
  barang(1, 'RGN-DIL-01', 'Diluent hematologi 20 L (untuk HM-50)', 1, { satuan_beli: 'jeriken', satuan_pakai: 'ml', isi_per_satuan_beli: '20000' }),
  barang(2, 'KTR-HEM-03', 'Kontrol hematologi tiga level (normal, rendah, tinggi)', 2, { satuan_beli: 'box', isi_per_satuan_beli: '6' }),
  barang(3, 'RGN-GLU-01', 'Reagen glukosa GOD-PAP', 1, { is_kso: true }),
  barang(4, 'BMHP-TAB-EDTA', 'Tabung vakum EDTA 3 ml tutup ungu', 3, { satuan_beli: 'box', satuan_pakai: 'pcs', isi_per_satuan_beli: '100',
    harga_terakhir: '185000', suhu_simpan: 'RUANG', perlu_lot: false }),
]
export const PENGGUNA = [
  { id: 1, username: 'admin1', nama: 'Admin Contoh', peran: 'ADMIN', no_sip: null, aktif: true, wajib_ganti_password: false,
    terakhir_login: '2026-12-29T01:05:00Z', terkunci: false },
  { id: 2, username: 'analis.pagi', nama: 'Analis Contoh Shift Pagi', peran: 'ANALIS', no_sip: null, aktif: true,
    wajib_ganti_password: true, terakhir_login: null, terkunci: false },
  { id: 3, username: 'dr.contoh', nama: 'dr. Contoh Jaga, Sp.PK', peran: 'DOKTER_PK', no_sip: '503/SIP/0001/2026', aktif: true,
    wajib_ganti_password: false, terakhir_login: '2026-12-28T07:40:00Z', terkunci: false },
  { id: 4, username: 'koordinator', nama: 'Koordinator Contoh', peran: 'KOORDINATOR', no_sip: null, aktif: false,
    wajib_ganti_password: false, terakhir_login: '2026-08-01T02:00:00Z', terkunci: false },
]
/** Satu akun terkunci: kolom aksi berisi "Ubah" dan "Buka kunci". */
export const PENGGUNA_TERKUNCI = PENGGUNA.map((u) => (u.id === 2 ? { ...u, terkunci: true } : u))

/**
 * GET untuk halaman Master data, Inventory › Pengaturan, dan Pengguna. `/master/alat` tidak di sini: di server mock
 * endpoint itu dijawab MSW koneksi alat (src/mocks/instruments.ts, data fiktif yang sama dengan halaman Alat lab).
 */
export const DATA_MASTER: Record<string, unknown> = {
  '/master/pemeriksaan': MASTER_PEMERIKSAAN, '/master/kategori': KATEGORI_PEMERIKSAAN, '/master/spesimen-tipe': SPESIMEN_TIPE,
  '/alat/profil': PROFIL_ALAT, '/inventory/master/barang': MASTER_BARANG,
  '/inventory/master/kategori': KATEGORI_INVENTORY, '/users': PENGGUNA, '/pengaturan': { batas_akun_tidak_aktif_hari: '90' },
}
/** Jawaban Simpan yang ditolak backend (galat validasi), untuk melihat letak pesan galat di dialog. */
export const TULIS_DITOLAK = { status: 422, json: { detail: 'Kode sudah dipakai data lain. Pakai kode lain.' } }

/**
 * Kata yang terbelah ke dua baris di dalam elemen (mis. "Userna|me"): tiap kata diukur dengan Range; kata yang
 * kotaknya berada di lebih dari satu baris berarti dipatah di tengah. Teks yang sengaja dipotong elipsis tidak
 * terbelah, jadi diperiksa terpisah (`terpotongElipsis`).
 */
export async function kataTerpatah(wadah: Locator): Promise<string[]> {
  return wadah.evaluate((akar) => {
    const hasil: string[] = []
    const jalan = document.createTreeWalker(akar, NodeFilter.SHOW_TEXT)
    for (let n = jalan.nextNode(); n; n = jalan.nextNode()) {
      const teks = n.textContent ?? ''
      for (const m of teks.matchAll(/\S+/g)) {
        const r = document.createRange()
        r.setStart(n, m.index)
        r.setEnd(n, m.index + m[0].length)
        const baris = new Set([...r.getClientRects()].filter((k) => k.width > 0).map((k) => Math.round(k.top)))
        if (baris.size > 1) hasil.push(m[0])
      }
    }
    return hasil
  })
}

/** Sel yang isinya terpotong (teks lebih lebar dari kotaknya, mis. elipsis). */
export async function terpotongElipsis(wadah: Locator): Promise<string[]> {
  return wadah.locator('td, th').evaluateAll((sel) => sel.flatMap((s) =>
    [s, ...s.querySelectorAll<HTMLElement>('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible')
      .map(() => (s.textContent ?? '').trim())))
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
