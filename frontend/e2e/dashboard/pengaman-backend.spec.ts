import { arahBackend, catatanServer, HEADER_TEST, pasangPengaman } from '../pengaman-backend'
import { expect, test } from './lis'

/**
 * Bukti pengaman backend (e2e/pengaman-backend.ts dan pengamanE2e di vite.config.ts) bekerja. Server 5197 (mode
 * mock); tidak ada backend yang perlu menyala, dan tidak ada permintaan yang benar-benar dikirim ke backend.
 * Test yang memakai `test.fail` lulus hanya bila memang gagal; untuk melihat pesan kegagalan aslinya, jalankan dengan
 * BUKTI_PENGAMAN_TAMPIL=1.
 */
const TAMPIL = !!process.env.BUKTI_PENGAMAN_TAMPIL

test('arahBackend: hanya permintaan yang bisa sampai ke backend asli yang ditandai', () => {
  expect(arahBackend('http://localhost:5197/api/v1/auth/saya')).toBe('proxy Vite ke backend')
  expect(arahBackend('http://localhost:5197/api')).toBe('proxy Vite ke backend')
  expect(arahBackend('http://127.0.0.1:8000/api/v1/health')).toBe('port backend')
  expect(arahBackend('http://localhost:8010/')).toBe('port backend')
  expect(arahBackend('https://lis.contoh.invalid/api/v1/order')).toBe('host di luar mesin ini')
  expect(arahBackend('http://localhost:5197/dashboard')).toBeNull()
  expect(arahBackend('http://localhost:5197/src/api/client.ts')).toBeNull()
  expect(arahBackend('http://localhost:5197/apiary')).toBeNull()
  expect(arahBackend('data:text/plain,halo')).toBeNull()
})

test('permintaan ke backend asli dicegat, tidak dikirim, dan dilaporkan dengan URL-nya', async ({ browser }) => {
  const ctx = await browser.newContext()
  const tertangkap: string[] = []
  await pasangPengaman(ctx, (pesan) => { tertangkap.push(pesan) })
  const page = await ctx.newPage()
  await page.goto('/favicon.svg')
  const hasil = await page.evaluate(async (urls) => Promise.all(urls.map(async (u) => {
    try { return `status ${(await fetch(u)).status}` } catch { return 'diblokir' }
  })), ['/api/v1/bukti-pengaman', 'http://127.0.0.1:8000/api/v1/health'])
  await ctx.close()
  // Proxy Vite yang tersambung (atau tidak) ke backend menjawab dengan status HTTP; "diblokir" berarti tidak pernah dikirim.
  expect(hasil).toEqual(['diblokir', 'diblokir'])
  expect(tertangkap).toHaveLength(2)
  expect(tertangkap.join('\n')).toContain('GET http://localhost:5197/api/v1/bukti-pengaman')
  expect(tertangkap.join('\n')).toContain('GET http://127.0.0.1:8000/api/v1/health')
})

test('test yang memanggil backend asli dari peramban GAGAL', async ({ page }) => {
  test.fail(!TAMPIL, 'Harus gagal karena memanggil backend asli')
  await page.goto('/favicon.svg')
  await page.evaluate(() => fetch('/api/v1/bukti-pengaman').catch(() => null))
  await page.waitForTimeout(500)
})

test('server Vite e2e tidak meneruskan /api ke backend: dicatat per test dan dijawab 503', async ({ baseURL }) => {
  const idLain = `bukti-server-${Date.now()}`
  const res = await fetch(`${baseURL}/api/v1/bukti-server`, { headers: { [HEADER_TEST]: idLain } })
  expect(res.status).toBe(503)
  expect((await res.json()).detail).toContain('Dicegat pengaman e2e')
  expect(await catatanServer(baseURL!, idLain)).toEqual([{ method: 'GET', url: '/api/v1/bukti-server', test: idLain }])
})

test('test yang permintaannya lolos sampai ke server Vite e2e GAGAL', async ({ baseURL }, info) => {
  test.fail(!TAMPIL, 'Harus gagal karena permintaannya sampai ke server')
  // Meniru permintaan yang lolos dari rute peramban (misalnya diteruskan Playwright saat halaman ditutup).
  await fetch(`${baseURL}/api/v1/bukti-lolos`, { headers: { [HEADER_TEST]: info.testId } })
})
