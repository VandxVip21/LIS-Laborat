/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * mockServiceWorker.js (MSW) perlu ada di public/ untuk `npm run dev:mock`, tetapi tidak boleh ikut ke
 * build produksi. Vite menyalin seluruh public/, jadi berkas itu dihapus dari folder hasil build.
 */
function buangWorkerMock(): Plugin {
  let keluaran = ''
  return {
    name: 'lis-buang-worker-mock',
    apply: 'build',
    configResolved(c) { keluaran = c.mode === 'mock' ? '' : resolve(c.root, c.build.outDir) },
    closeBundle() { if (keluaran) rmSync(resolve(keluaran, 'mockServiceWorker.js'), { force: true }) },
  }
}

/**
 * /validasi/:token (halaman dokter) dilayani dari validasi.html: judul dan Open Graph umum untuk pratinjau
 * WhatsApp, noindex, no-referrer. Di dev dan preview, path itu diarahkan ke validasi.html di sini; di server
 * produksi lewat rewrite Caddy (frontend/docs/api-requests.md).
 */
function halamanValidasi(): Plugin {
  const arahkan = (req: { url?: string }, _res: unknown, next: () => void) => {
    if (req.url?.startsWith('/validasi/')) req.url = '/validasi.html'
    next()
  }
  return {
    name: 'lis-halaman-validasi',
    configureServer(s) { s.middlewares.use(arahkan) },
    configurePreviewServer(s) { s.middlewares.use(arahkan) },
  }
}

/**
 * Server e2e tanpa backend (LIS_E2E_TANPA_BACKEND=1, diisi playwright.{kritis-wa,koneksi-alat,dashboard}.config.ts):
 * proxy /api ke backend dimatikan. Permintaan /api yang sampai ke server (tidak dijawab MSW atau stub Playwright)
 * dicatat lalu dijawab 503, tidak pernah diteruskan. Catatannya dibaca e2e/pengaman-backend.ts lewat
 * GET /__pengaman-e2e?test=<id> (id test dari header x-lis-e2e-test), dan test yang punya catatan digagalkan.
 */
const TANPA_BACKEND = process.env.LIS_E2E_TANPA_BACKEND === '1'

function pengamanE2e(): Plugin {
  const bocor: { method: string; url: string; test: string | null }[] = []
  return {
    name: 'lis-pengaman-e2e',
    apply: 'serve',
    configureServer(s) {
      s.middlewares.use((req, res, next) => {
        const url = req.url ?? ''
        if (url.startsWith('/__pengaman-e2e')) {
          const id = new URL(url, 'http://x').searchParams.get('test')
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(bocor.filter((b) => b.test === id)))
          return
        }
        if (url === '/api' || url.startsWith('/api/') || url.startsWith('/api?')) {
          const test = req.headers['x-lis-e2e-test']
          bocor.push({ method: req.method ?? '?', url, test: typeof test === 'string' ? test : null })
          s.config.logger.error(`[pengaman e2e] permintaan ke backend dicegat: ${req.method} ${url}`)
          res.statusCode = 503
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ detail: 'Dicegat pengaman e2e: server ini berjalan tanpa backend.' }))
          return
        }
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [vue(), buangWorkerMock(), halamanValidasi(), ...(TANPA_BACKEND ? [pengamanE2e()] : [])],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        validasi: fileURLToPath(new URL('./validasi.html', import.meta.url)),
      },
    },
  },
  server: { proxy: TANPA_BACKEND ? {} : { '/api': 'http://127.0.0.1:8000' } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    // Paling banyak setengah jumlah CPU. Dengan semua CPU, test pertama tiap file (pemasangan Naive UI dan MSW pertama,
    // sekitar 1,5 detik) bisa melewati batas 5 detik saat mesin juga menjalankan dev server, backend, dan peramban.
    maxWorkers: '50%',
  },
})
