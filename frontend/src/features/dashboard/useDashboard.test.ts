import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { focusManager, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { dashboardHandlers } from '@/mocks/dashboard'
import { resetScenario, setScenario, type Scenario } from '@/mocks/scenarios'
import { INTERVAL_DASHBOARD_MS, useDashboard } from './useDashboard'

/**
 * Perilaku data Dashboard lewat composable-nya saja (komponen penampung kosong, tanpa tampilan).
 * Jam dipalsukan; setiap jeda (60 detik polling, 2 detik coba ulang) dimajukan secara eksplisit.
 */
let laporanKe = 0
const server = setupServer(...dashboardHandlers)
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  server.events.on('request:start', ({ request }) => { if (request.url.includes('/laporan/dashboard')) laporanKe++ })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.events.removeAllListeners(); server.close(); vi.unstubAllGlobals() })

let w: VueWrapper | null = null
beforeEach(() => {
  resetScenario(); laporanKe = 0
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date('2026-12-24T08:00:00+07:00'))
})
afterEach(() => {
  w?.unmount(); w = null
  focusManager.setFocused(undefined)
  vi.useRealTimers(); server.resetHandlers()
})

async function pasang(skenario: Scenario = 'dashboard_ramai') {
  setScenario(skenario)
  let d!: ReturnType<typeof useDashboard>
  const Penampung = defineComponent({ setup() { d = useDashboard(ref(true), ref('ANALIS')); return () => null } })
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5_000 } } })
  w = mount(Penampung, { global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
  await selesai()
  return d
}
const selesai = async () => { await flushPromises(); await vi.advanceTimersByTimeAsync(0); await flushPromises() }
const maju = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await selesai() }
const jamTerakhir = (d: ReturnType<typeof useDashboard>) =>
  d.terakhir.value?.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })
const gagalkanLaporan = () => server.use(http.get('*/api/v1/laporan/dashboard', () =>
  HttpResponse.json({ detail: 'Server bermasalah.' }, { status: 500 })))

describe('pembaruan otomatis', () => {
  it('dimuat ulang tiap 60 detik', async () => {
    await pasang()
    expect(laporanKe).toBe(1)
    await maju(INTERVAL_DASHBOARD_MS)
    expect(laporanKe).toBe(2)
  })

  it('berhenti saat tab tersembunyi, langsung dimuat ulang saat tab kembali', async () => {
    await pasang()
    focusManager.setFocused(false)
    await maju(INTERVAL_DASHBOARD_MS * 3)
    expect(laporanKe).toBe(1)
    focusManager.setFocused(true)
    await selesai()
    expect(laporanKe).toBe(2)
  })
})

describe('jam data terakhir', () => {
  it('maju setelah pembaruan berhasil', async () => {
    const d = await pasang()
    expect(jamTerakhir(d)).toBe('08.00')
    await maju(INTERVAL_DASHBOARD_MS)
    expect(jamTerakhir(d)).toBe('08.01')
  })

  it('tidak ikut jam sekarang bila pembaruan gagal', async () => {
    const d = await pasang()
    gagalkanLaporan()
    await maju(INTERVAL_DASHBOARD_MS)
    await maju(2_000) // satu kali coba ulang
    expect(d.laporan.isError.value).toBe(true)
    expect(jamTerakhir(d)).toBe('08.00')
  })
})

describe('pembaruan di latar dan galat per bagian', () => {
  it('data lama tetap ada selama memuat ulang dan setelah pembaruan gagal', async () => {
    const d = await pasang()
    let lepas: () => void = () => {}
    server.use(http.get('*/api/v1/laporan/dashboard', () =>
      new Promise<Response>((r) => { lepas = () => r(HttpResponse.json({ detail: 'x' }, { status: 500 })) })))
    await vi.advanceTimersByTimeAsync(INTERVAL_DASHBOARD_MS)
    expect(d.laporan.isFetching.value).toBe(true)
    expect(d.laporan.data.value).toBeDefined()
    expect(d.item.value).toHaveLength(3)
    gagalkanLaporan()
    lepas()
    await maju(2_000)
    expect(d.laporan.isError.value).toBe(true)
    expect(d.item.value).toHaveLength(3)
  })

  it('/alat/status gagal tidak mengganggu laporan dan QC', async () => {
    const d = await pasang('dashboard_galat_sebagian')
    await maju(2_000)
    expect(d.alat.isError.value).toBe(true)
    expect(d.laporan.isSuccess.value).toBe(true)
    expect(d.qc.isSuccess.value).toBe(true)
    expect(d.item.value.map((i) => i.jenis)).toEqual(['kritis', 'alat_terputus'])
  })
})
