import { test as dasar, expect, type BrowserContext } from '@playwright/test'

/**
 * Pengaman e2e tanpa backend. Dipakai keempat config Playwright yang TIDAK boleh menyentuh backend asli:
 * playwright.kritis-wa.config.ts, playwright.koneksi-alat.config.ts, playwright.dashboard.config.ts,
 * playwright.tata-letak.config.ts (lewat `test` di e2e/<fitur>/lis.ts, yang diturunkan dari `test` di sini).
 *
 * Pengecualian, sengaja memakai backend: playwright.config.ts (e2e/alur-lengkap.spec.ts, full-stack, backend di port
 * 8010 dan database lis_test). Spec itu memakai `test` bawaan Playwright, bukan file ini.
 *
 * Permintaan yang bisa sampai ke backend asli:
 * - path `/api` di server Vite e2e: tanpa jawaban MSW atau stub, proxy Vite meneruskannya ke 127.0.0.1:8000;
 * - port backend (8000 untuk uvicorn dev, 8010 untuk e2e full-stack) di host mana pun;
 * - host di luar mesin ini (server LIS sungguhan atau layanan lain).
 * Permintaan seperti itu dibatalkan sebelum dikirim, lalu test GAGAL dengan pesan yang menyebut method dan URL-nya.
 *
 * Rute pengaman dipasang paling awal, jadi prioritasnya paling rendah (Playwright menjalankan rute terakhir yang
 * didaftarkan lebih dulu): stub dan MSW tetap menjawab endpoint yang memang mereka tangani, dan hanya permintaan yang
 * akan lolos ke jaringan yang sampai ke sini. Konteks yang dibuat sendiri oleh test (`browser.newContext()`) ikut
 * dipasangi pengaman.
 */
const HOST_LOKAL = String.raw`(?:localhost|127\.0\.0\.1|\[::1\])`
const PORT_BACKEND = String.raw`(?:8000|8010)`
/** Satu pola untuk ketiga jenis, supaya pencocokan dilakukan peramban dan permintaan lain (modul Vite) tidak ikut dicegat. */
const POLA = new RegExp(
  String.raw`^(?:https?|wss?)://(?:[^/?#]*:${PORT_BACKEND}(?:[/?#]|$)`
  + String.raw`|${HOST_LOKAL}(?::\d+)?/api(?:[/?#]|$)`
  + String.raw`|(?!${HOST_LOKAL}(?::\d+)?(?:[/?#]|$)))`,
)

/**
 * Pola stub endpoint LIS: hanya `/api/v1/` di server Vite e2e (port 51xx). Sengaja tidak cocok dengan port backend
 * atau host lain, supaya permintaan ke sana tidak "terjawab" stub dan tetap sampai ke pengaman.
 */
export const API_E2E = /^http:\/\/localhost:51\d\d\/api\/v1\//

export type ArahBackend = 'proxy Vite ke backend' | 'port backend' | 'host di luar mesin ini'

/** Ke mana permintaan ini akan sampai bila tidak dijawab MSW atau stub; null bila tidak menuju backend. */
export function arahBackend(url: string): ArahBackend | null {
  if (!POLA.test(url)) return null
  const u = new URL(url)
  if (u.port === '8000' || u.port === '8010') return 'port backend'
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) return 'host di luar mesin ini'
  return 'proxy Vite ke backend'
}

function pesan(method: string, url: string) {
  return `Permintaan ke backend asli dicegat (${arahBackend(url)}): ${method} ${url}. `
    + 'e2e ini tidak boleh menyentuh backend: jawab lewat MSW atau stub di e2e/<fitur>/lis.ts.'
}

/** Pasang pengaman di satu konteks. `lapor` dipanggil sekali per permintaan yang dicegat. */
export async function pasangPengaman(ctx: BrowserContext, lapor: (pesan: string) => void) {
  await ctx.route(POLA, async (r) => {
    const req = r.request()
    await r.abort('blockedbyclient').catch(() => {})
    lapor(pesan(req.method(), req.url()))
  })
  await ctx.routeWebSocket(POLA, (ws) => {
    ws.close({ code: 1008, reason: 'Dicegat pengaman e2e' })
    lapor(pesan('WebSocket', ws.url()))
  })
}

/** Header penanda test di setiap permintaan, supaya catatan server Vite bisa dikaitkan ke test yang membuatnya. */
export const HEADER_TEST = 'x-lis-e2e-test'

/** Catatan server Vite e2e (vite.config.ts, pengamanE2e): permintaan /api yang sampai ke server untuk satu test. */
export async function catatanServer(baseURL: string, idTest: string): Promise<{ method: string; url: string }[]> {
  const res = await fetch(new URL(`/__pengaman-e2e?test=${encodeURIComponent(idTest)}`, baseURL))
  const teks = await res.text()
  try {
    return JSON.parse(teks)
  } catch {
    throw new Error(`Server ${baseURL} tidak berjalan dengan LIS_E2E_TANPA_BACKEND=1: proxy /api ke backend mungkin aktif.`)
  }
}

/**
 * `test` dasar untuk e2e tanpa backend. Dua lapis:
 * 1. Peramban (`pengamanBackend`): rute pengaman di setiap konteks. Test langsung gagal saat permintaan dicegat
 *    (galat dari penangan rute dilaporkan Playwright sebagai kegagalan test yang berjalan), dan daftar lengkapnya
 *    diperiksa lagi setelah test.
 * 2. Server (`pengamanServer`): server Vite e2e tidak punya proxy ke backend; permintaan /api yang tetap sampai ke
 *    server (misalnya yang diteruskan Playwright saat halaman ditutup, di luar jangkauan rute) dicatat per test lewat
 *    HEADER_TEST. Diperiksa setelah konteks ditutup, jadi permintaan di detik terakhir test ikut terhitung.
 */
export const test = dasar.extend<{ pengamanServer: void; pengamanBackend: string[] }>({
  extraHTTPHeaders: async ({}, pakai, info) => { await pakai({ [HEADER_TEST]: info.testId }) },

  // Tidak bergantung pada `context`, jadi dibongkar SETELAH konteks ditutup.
  pengamanServer: [async ({ baseURL }, pakai, info) => {
    await pakai()
    if (!baseURL) return
    await new Promise((r) => setTimeout(r, 300))
    const bocor = await catatanServer(baseURL, info.testId)
    expect(bocor.map((b) => `${b.method} ${baseURL}${b.url}`),
      'Permintaan /api yang sampai ke server Vite e2e (akan diteruskan ke backend bila proxy aktif)').toEqual([])
  }, { auto: true }],

  pengamanBackend: [async ({ context, browser }, pakai, info) => {
    const dicegat: string[] = []
    const lapor = (p: string) => { dicegat.push(p); throw new Error(p) }
    await pasangPengaman(context, lapor)
    const asli = browser.newContext
    browser.newContext = async (opsi = {}) => {
      const c = await asli.call(browser, { ...opsi, extraHTTPHeaders: { ...opsi.extraHTTPHeaders, [HEADER_TEST]: info.testId } })
      await pasangPengaman(c, lapor)
      return c
    }
    try {
      await pakai(dicegat)
    } finally {
      browser.newContext = asli
    }
    expect(dicegat, 'Permintaan ke backend asli selama test (harus kosong)').toEqual([])
  }, { auto: true }],
})
export { expect }
