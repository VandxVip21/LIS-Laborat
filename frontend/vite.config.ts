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

export default defineConfig({
  plugins: [vue(), buangWorkerMock(), halamanValidasi()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        validasi: fileURLToPath(new URL('./validasi.html', import.meta.url)),
      },
    },
  },
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    // Paling banyak setengah jumlah CPU. Dengan semua CPU, test pertama tiap file (pemasangan Naive UI dan MSW pertama,
    // sekitar 1,5 detik) bisa melewati batas 5 detik saat mesin juga menjalankan dev server, backend, dan peramban.
    maxWorkers: '50%',
  },
})
