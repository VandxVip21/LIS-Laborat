import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useSesi } from '@/stores/sesi'
import AppLayout from './AppLayout.vue'

/**
 * Lencana nilai kritis saat flag kritis-wa MENYALA (menu "Nilai kritis" ada). Keputusan 5 (24-12-2026): dengan flag
 * dashboard menyala, lencana kritis terlambat pindah dari Hasil ke Nilai kritis; angka yang sama tidak pernah tampil
 * di dua menu. Flag dashboard mati: tetap di Hasil seperti sebelumnya (pembanding).
 */
const flag = vi.hoisted(() => ({ dashboard: false }))
vi.mock('@/features/dashboard/flag', () => ({ get FITUR_DASHBOARD_BARU() { return flag.dashboard } }))
vi.mock('@/features/critical/flag', async (asli) => ({ ...(await asli<typeof import('@/features/critical/flag')>()), FITUR_KRITIS_WA: true }))

const server = setupServer(
  http.get('*/api/v1/hasil/peringatan', () => HttpResponse.json({
    kritis_belum_lapor: 2, kritis_terlambat: 1, batas_menit: 30, revisi_belum_disampaikan: 2,
    pesan_alat_perlu_tindakan: 0, layanan_alat_mati: false,
  })),
  http.get('*/api/v1/alat/status', () => HttpResponse.json([])),
  http.get('*/api/v1/inventory/peringatan', () => HttpResponse.json({ stok_menipis: 0, kedaluwarsa_30_hari: 0, suhu_belum_diisi: 0, pemakaian_tertunda: 0 })),
)
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.close(); vi.unstubAllGlobals() })

let w: VueWrapper | null = null
beforeEach(() => { flag.dashboard = false })
afterEach(() => { w?.unmount(); w = null; document.body.innerHTML = '' })

async function pasang(path = '/lain') {
  const pinia = createPinia()
  setActivePinia(pinia)
  useSesi().pengguna = { id: 7, username: 'contoh', nama: 'Analis Contoh', peran: 'ANALIS', wajib_ganti_password: false, alasan_ganti_password: null }
  const kosong = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/nilai-kritis', name: 'nilai-kritis', component: kosong },
    { path: '/hasil', name: 'hasil', component: kosong },
    { path: '/:p(.*)*', name: 'lain', component: kosong },
  ] })
  await router.push(path)
  await router.isReady()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  w = mount(AppLayout, {
    global: { plugins: [pinia, router, [VueQueryPlugin, { queryClient }]], stubs: { RouterLink: RouterLinkStub, AlarmProvider: true } },
  })
  await flushPromises()
  await flushPromises()
  return w
}
const rapikan = (s: string) => s.replace(/\s+/g, ' ').trim()
function lencana(wr: VueWrapper, nama: string) {
  const menu = wr.findAllComponents(RouterLinkStub).find((l) => (l.props('to') as { name?: string }).name === nama)
  expect(menu, `menu ${nama}`).toBeDefined()
  const l = menu!.find('.lencana')
  if (!l.exists()) return null
  return { angka: rapikan(l.text().replace(l.find('.sr').text(), '')), nada: l.classes().includes('kritis') ? 'kritis' : 'waspada', judul: l.find('.sr').text() }
}

describe('lencana nilai kritis, flag kritis-wa menyala', () => {
  it('flag dashboard menyala: kritis terlambat di Nilai kritis, Hasil hanya koreksi', async () => {
    flag.dashboard = true
    const wr = await pasang()
    expect(lencana(wr, 'nilai-kritis')).toEqual({ angka: '1', nada: 'kritis', judul: '1 nilai kritis terlambat dilaporkan' })
    expect(lencana(wr, 'hasil')).toEqual({ angka: '2', nada: 'waspada', judul: '2 koreksi belum disampaikan' })
  })

  it('flag dashboard mati: tetap di Hasil, Nilai kritis tanpa lencana (pembanding)', async () => {
    const wr = await pasang()
    expect(lencana(wr, 'hasil')).toEqual({ angka: '3', nada: 'kritis', judul: '1 nilai kritis terlambat, 2 koreksi belum disampaikan' })
    expect(lencana(wr, 'nilai-kritis')).toBeNull()
  })
})

/** Chip "nilai kritis terlambat" di jalur notifikasi (T-01) mengikuti tempat lencananya. */
const chipKritis = (wr: VueWrapper) => wr.findAllComponents(RouterLinkStub).find((l) => l.attributes('data-isi') === 'kritis_terlambat')

describe('chip nilai kritis terlambat, flag kritis-wa menyala', () => {
  it('flag dashboard menyala: mengarah ke Nilai kritis dan tidak diulang di halaman itu', async () => {
    flag.dashboard = true
    expect(chipKritis(await pasang())!.props('to')).toEqual({ name: 'nilai-kritis' })
    w!.unmount(); w = null
    expect(chipKritis(await pasang('/nilai-kritis'))).toBeUndefined()
    w!.unmount(); w = null
    // Hasil › Perlu diisi bukan lagi tujuannya: tetap tampil di sana.
    expect(chipKritis(await pasang('/hasil?tahap=isi'))).toBeDefined()
  })

  it('flag dashboard mati: tetap ke Hasil › Perlu diisi seperti sebelumnya', async () => {
    expect(chipKritis(await pasang())!.props('to')).toEqual({ name: 'hasil', query: { tahap: 'isi' } })
  })
})
