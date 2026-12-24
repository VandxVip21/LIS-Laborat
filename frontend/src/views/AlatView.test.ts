import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { NMessageProvider } from 'naive-ui'
import { handlers } from '@/mocks/handlers'
import { resetInstrumentDb } from '@/mocks/instruments'
import { resetScenario } from '@/mocks/scenarios'
import { INTERVAL_STATUS_MS } from '@/features/koneksi-alat/useStatusAlat'
import { useSesi } from '@/stores/sesi'
import AlatView from './AlatView.vue'

// Flag koneksi alat menyala untuk file ini (di Vitest MODE = 'test', jadi bawaannya mati).
vi.mock('@/features/koneksi-alat/flag', async (asli) => ({
  ...(await asli<typeof import('@/features/koneksi-alat/flag')>()),
  FITUR_KONEKSI_ALAT: true,
}))

// Batas waktu khusus file ini (bukan global, bukan jeda aplikasi): memasang halaman Alat lab lengkap di jsdom lambat
// saat semua file berjalan paralel. Satu-satunya test yang memasang AlatView, karena yang diuji justru halamannya.
vi.setConfig({ testTimeout: 20_000 })

/** Keputusan tahap 3: banner "Layanan interfacing tidak berjalan" dan daftar Koneksi alat memakai SATU query /alat/status. */
const permintaan: string[] = []
const server = setupServer(
  http.get('*/api/v1/master/kategori', () => HttpResponse.json([{ id: 3, nama: 'Imunoserologi', urutan: 3 }])),
  http.get('*/api/v1/alat/profil', () => HttpResponse.json([])),
  ...handlers,
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'GET') permintaan.push(new URL(request.url).pathname)
  })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.events.removeAllListeners(); server.close(); vi.unstubAllGlobals() })

let w: VueWrapper | null = null
beforeEach(() => {
  resetScenario(); resetInstrumentDb(); permintaan.length = 0
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
})
afterEach(() => { w?.unmount(); w = null; vi.useRealTimers(); server.resetHandlers(); document.body.innerHTML = '' })

const maju = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const hitung = (path: string) => permintaan.filter((p) => p === `/api/v1${path}`).length

describe('AlatView dengan flag koneksi alat', () => {
  it('hanya satu permintaan /alat/status per siklus 15 detik (banner, saringan, dan daftar berbagi satu query)', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    useSesi().pengguna = { id: 1, username: 'contoh', nama: 'Petugas Contoh', peran: 'ADMIN', wajib_ganti_password: false, alasan_ganti_password: null }
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    w = mount(defineComponent({ render: () => h(NMessageProvider, null, () => h(AlatView)) }), {
      global: { plugins: [pinia, [VueQueryPlugin, { queryClient }]], stubs: { RouterLink: RouterLinkStub } },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(document.querySelector('tr[data-alat="101"]')).not.toBeNull())
    expect(hitung('/alat/status')).toBe(1)

    for (let siklus = 1; siklus <= 3; siklus++) {
      await maju(INTERVAL_STATUS_MS)
      expect(hitung('/alat/status'), `setelah siklus ${siklus}`).toBe(1 + siklus)
    }
    // Di antara dua siklus tidak ada permintaan tambahan. (Setengah siklus: vi.waitFor di atas sudah memajukan jam
    // beberapa milidetik, jadi batas siklus tidak tepat di kelipatan 15 detik dari titik ini.)
    await maju(INTERVAL_STATUS_MS / 2)
    expect(hitung('/alat/status')).toBe(4)
    // Kategori dan profil hanya sekali; daftar pesan tetap diperbarui tiap siklus oleh halaman.
    expect(hitung('/master/kategori')).toBe(1)
    expect(hitung('/alat/profil')).toBe(1)
    expect(permintaan.filter((p) => p.startsWith('/api/v1/alat/pesan')).length).toBe(4)
  })
})
