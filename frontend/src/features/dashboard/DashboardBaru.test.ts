import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import type { Peran } from '@/api/tipe'
import AppLayout from '@/layouts/AppLayout.vue'
import { contohDashboard } from '@/mocks/dashboard'
import { handlers } from '@/mocks/handlers'
import { resetInstrumentDb } from '@/mocks/instruments'
import { resetScenario, setScenario } from '@/mocks/scenarios'
import { useSesi } from '@/stores/sesi'
import DashboardBaru from './DashboardBaru.vue'
import { INTERVAL_DASHBOARD_MS } from './useDashboard'
import { laporanDashboardDimuat, TEMPAT_DI_DASHBOARD, type IsiBanner } from './sinyal'

/**
 * Halaman Dashboard baru. Bagian-bagiannya diuji sendiri-sendiri (KepalaDashboard, PerluTindakan, …) dan data
 * lewat useDashboard.test.ts. Di sini: pilihan dashboard per peran dan sinyal banner (komponen anak di-stub), plus
 * SATU test integrasi: AppLayout + DashboardBaru dengan mock dashboard_ramai, termasuk kesetaraan isi banner.
 */
vi.mock('./flag', () => ({ FITUR_DASHBOARD_BARU: true }))

const server = setupServer(
  ...handlers,
  // Panel "Pasien belum selesai" memuat /order per tanggal; di test kosong.
  http.get('*/api/v1/order', () => HttpResponse.json([])),
  http.get('*/api/v1/inventory/peringatan', () => HttpResponse.json({ stok_menipis: 0, kedaluwarsa_30_hari: 0, suhu_belum_diisi: 0, pemakaian_tertunda: 0 })),
  http.all('*/api/v1/*', () => HttpResponse.json({ detail: 'tidak di-mock di test' }, { status: 418 })),
)
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.close(); vi.unstubAllGlobals() })

let w: VueWrapper | null = null
beforeEach(() => { resetScenario(); resetInstrumentDb(); setScenario('dashboard_ramai') })
afterEach(() => { w?.unmount(); w = null; vi.useRealTimers(); server.resetHandlers(); document.body.innerHTML = '' })

function siapkan(peran: Peran) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useSesi().pengguna = { id: 7, username: 'contoh', nama: 'Petugas Contoh', peran, wajib_ganti_password: false, alasan_ganti_password: null }
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5_000 } } })
  return { pinia, queryClient }
}
const selesai = async () => { await flushPromises(); await vi.advanceTimersByTimeAsync(0); await flushPromises() }
const rapikan = (s: string) => s.replace(/\s+/g, ' ').trim()

// ------------------------------------------------------------------ dangkal: peran dan sinyal banner
describe('dashboard per peran, sinyal banner (komponen anak di-stub)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date('2026-12-24T08:00:00+07:00'))
  })
  function pasang(peran: Peran = 'ANALIS') {
    const { pinia, queryClient } = siapkan(peran)
    w = mount(DashboardBaru, { shallow: true, global: { plugins: [pinia, [VueQueryPlugin, { queryClient }]] } })
    return w
  }
  const gagalkanLaporan = () => server.use(http.get('*/api/v1/laporan/dashboard', () =>
    HttpResponse.json({ detail: 'Server bermasalah.' }, { status: 500 })))

  it.each<Peran>(['KASIR', 'SAMPLING'])('%s tetap melihat dashboard lama', async (peran) => {
    const wr = pasang(peran)
    await selesai()
    expect(wr.findComponent({ name: 'DashboardView' }).exists()).toBe(true)
    expect(wr.findComponent({ name: 'PerluTindakan' }).exists()).toBe(false)
    expect(laporanDashboardDimuat.value).toBe(false)
  })

  it.each<Peran>(['ANALIS', 'ADMIN', 'DOKTER_PK', 'KOORDINATOR'])('%s melihat dashboard baru', async (peran) => {
    const wr = pasang(peran)
    await selesai()
    expect(wr.findComponent({ name: 'DashboardView' }).exists()).toBe(false)
    for (const nama of ['KepalaDashboard', 'PerluTindakan', 'AlurSampel', 'HariIni', 'AlatLab']) {
      expect(wr.findComponent({ name: nama }).exists(), nama).toBe(true)
    }
    expect(wr.find('#pasien-belum-selesai').exists()).toBe(true)
  })

  it('sinyal banner: true hanya saat laporan berhasil dimuat, false saat gagal diperbarui dan saat ditutup', async () => {
    const wr = pasang()
    expect(laporanDashboardDimuat.value).toBe(false)
    await selesai()
    expect(laporanDashboardDimuat.value).toBe(true)
    gagalkanLaporan()
    await vi.advanceTimersByTimeAsync(INTERVAL_DASHBOARD_MS)
    await vi.advanceTimersByTimeAsync(2_000) // satu kali coba ulang
    await selesai()
    expect(laporanDashboardDimuat.value).toBe(false)
    server.resetHandlers()
    await vi.advanceTimersByTimeAsync(INTERVAL_DASHBOARD_MS)
    await selesai()
    expect(laporanDashboardDimuat.value).toBe(true)
    wr.unmount(); w = null
    expect(laporanDashboardDimuat.value).toBe(false)
  })

  it('laporan gagal sejak awal: sinyal tetap false', async () => {
    gagalkanLaporan()
    pasang()
    await selesai()
    await vi.advanceTimersByTimeAsync(2_000)
    await selesai()
    expect(laporanDashboardDimuat.value).toBe(false)
  })
})

// ------------------------------------------------------------------ integrasi
/**
 * Kolom /hasil/peringatan yang bukan butir banner sendiri. Kolom baru di jawaban itu membuat test gagal sampai
 * digolongkan: butir banner (data-isi, IsiBanner) atau masuk daftar ini dengan alasannya.
 */
const BUKAN_ISI_BANNER: Record<string, string> = {
  batas_menit: 'angka di teks butir kritis terlambat',
  kritis_belum_lapor: 'banner hanya menampilkan yang sudah lewat batas (kritis_terlambat)',
}

describe('integrasi: AppLayout + DashboardBaru (dashboard_ramai, analis)', () => {
  it('semua bagian tampil, dan tiap isi banner tampil di dashboard ATAU tetap di banner', async () => {
    const { pinia, queryClient } = siapkan('ANALIS')
    const router = createRouter({ history: createMemoryHistory(), routes: [
      { path: '/dashboard', name: 'dashboard', component: DashboardBaru },
      { path: '/:p(.*)*', name: 'lain', component: { render: () => null } },
    ] })
    await router.push('/lain')
    await router.isReady()
    const Akar = defineComponent({ render: () => h(AppLayout, null, { default: () => h(RouterView) }) })
    w = mount(Akar, {
      global: { plugins: [pinia, router, [VueQueryPlugin, { queryClient }]], stubs: { RouterLink: RouterLinkStub, AlarmProvider: true } },
      attachTo: document.body,
    })
    const isiBanner = () => w!.findAll('.eskalasi > *').map((b) => b.attributes('data-isi') as IsiBanner)
    await vi.waitFor(() => expect(isiBanner()).toHaveLength(4))

    // Halaman lain: semua jenis isi tampil, masing-masing bertanda dan tergolong.
    const semua = isiBanner()
    expect(semua.every(Boolean), 'tiap butir banner bertanda data-isi').toBe(true)
    expect([...semua].sort()).toEqual(Object.keys(TEMPAT_DI_DASHBOARD).sort())
    const kolom = Object.keys(contohDashboard('dashboard_ramai').peringatan).filter((k) => !(k in BUKAN_ISI_BANNER))
    expect(kolom.sort(), 'kolom /hasil/peringatan = butir banner + BUKAN_ISI_BANNER').toEqual([...semua].sort())

    // Dashboard: bagian-bagiannya tampil.
    await router.push('/dashboard')
    await vi.waitFor(() => expect(w!.findAll('.item')).toHaveLength(3))
    expect(rapikan(w.get('h1').text())).toBe('Dashboard')
    // h2 di menu samping (kelompok menu) dilewati: hanya isi halaman.
    expect(w.findAll('main h2').map((x) => rapikan(x.text()))).toEqual([
      'Perlu tindakan sekarang', 'Alur sampel, yang belum selesai', 'Hari ini', 'Alat lab', 'Pasien belum selesai',
    ])
    expect(w.findAll('ol.alur > li')).toHaveLength(5)
    expect(w.findAll('.kotak')).toHaveLength(4)
    expect(w.findAll('.alat-lab tbody tr')).toHaveLength(5)
    // /order kosong di test: cadangan dari panel di bawah = 0, sampai backend mengirim angkanya.
    await vi.waitFor(() => expect(rapikan(w!.findAll('ul.baris-kecil > li')[2].text())).toBe('Pasien order kemarin yang belum selesai 0'))

    // Kesetaraan: yang hilang dari banner benar-benar tampil di dashboard; yang belum punya tempat tetap di banner.
    await vi.waitFor(() => expect(laporanDashboardDimuat.value).toBe(true))
    await flushPromises()
    const diBanner = isiBanner()
    for (const isi of semua) {
      if (diBanner.includes(isi)) continue
      expect(w.find(`[data-isi-banner="${isi}"]`).exists(), `"${isi}" disembunyikan dari banner tapi tidak tampil di dashboard`).toBe(true)
    }
    expect([...diBanner].sort()).toEqual(semua.filter((i) => TEMPAT_DI_DASHBOARD[i] === null).sort())
  })
})
