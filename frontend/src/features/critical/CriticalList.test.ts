import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { NMessageProvider } from 'naive-ui'
import type { Peran } from '@/api/tipe'
import { resetCriticalDb } from '@/mocks/critical'
import { resetScenario, setScenario } from '@/mocks/scenarios'
import { server } from '@/mocks/server'
import { useSesi } from '@/stores/sesi'
import CriticalList from './CriticalList.vue'

/** Keputusan 21-12-2026: Dokter PK boleh menangani dan melapor dari halaman Nilai kritis, tanpa alarm. */
let panggilan: string[] = []
beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST') panggilan.push(new URL(request.url).pathname)
  })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.close(); vi.unstubAllGlobals() })
beforeEach(() => { panggilan = []; resetScenario(); resetCriticalDb(); setScenario('critical') })
afterEach(() => { server.resetHandlers(); document.body.innerHTML = '' })

async function pasang(peran: Peran): Promise<VueWrapper> {
  const pinia = createPinia()
  setActivePinia(pinia)
  useSesi().pengguna = { id: 1, username: 'contoh', nama: 'Petugas Contoh', peran, wajib_ganti_password: false, alasan_ganti_password: null }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const w = mount(defineComponent({ render: () => h(NMessageProvider, null, () => h(CriticalList)) }), {
    global: { plugins: [pinia, [VueQueryPlugin, { queryClient }]] },
    attachTo: document.body,
  })
  await vi.waitFor(() => expect(w.text()).toContain('Pasien Contoh 03'))
  return w
}
const tombol = (teks: string) => [...document.querySelectorAll('button')].filter((b) => b.textContent?.includes(teks))
const baris = (w: VueWrapper, nama: string) => w.findAll('tbody tr').find((tr) => tr.text().includes(nama))!

describe('lapor nilai kritis dari halaman Nilai kritis', () => {
  it('DOKTER_PK: kasus baru punya "Tangani dan lapor"; menekannya mencatat Tangani lalu membuka formulir', async () => {
    const w = await pasang('DOKTER_PK')
    expect(baris(w, 'Pasien Contoh 03').text()).toContain('Baru')
    expect(tombol('Tangani dan lapor')).toHaveLength(1)
    // Kasus yang sudah dilaporkan atau selesai tidak punya tombol.
    expect(baris(w, 'Pasien Contoh 01').find('button').exists()).toBe(false)
    expect(baris(w, 'Pasien Contoh 02').find('button').exists()).toBe(false)

    tombol('Tangani dan lapor')[0]!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Catat laporan nilai kritis'))
    expect(panggilan).toEqual(['/api/v1/critical-cases/9003/acknowledge'])
    expect(document.body.textContent).toContain('Penerima sudah mengulang nilai (read-back)')
    expect(baris(w, 'Pasien Contoh 03').text()).toContain('Ditangani')
    // Dialog biasa, bukan alarm: bisa ditutup dan tidak ada panel berbunyi.
    expect(document.querySelector('.panel-kritis')).toBeNull()
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    w.unmount()
  })

  it('DOKTER_PK: simpan tanpa read-back ditolak dan tidak memanggil report', async () => {
    const w = await pasang('DOKTER_PK')
    tombol('Tangani dan lapor')[0]!.click()
    await vi.waitFor(() => expect(tombol('Simpan dan tutup kasus')).toHaveLength(1))
    tombol('Simpan dan tutup kasus')[0]!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Laporan belum bisa disimpan'))
    await flushPromises()
    expect(panggilan.filter((p) => p.endsWith('/report'))).toEqual([])
    w.unmount()
  })

  it('DOKTER_PK: kasus "Ditangani" yang ditutup sebelum disimpan bisa dibuka lagi lewat "Isi laporan"', async () => {
    const w = await pasang('DOKTER_PK')
    tombol('Tangani dan lapor')[0]!.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Catat laporan nilai kritis'))
    ;(document.querySelector('.lapor-dialog button[aria-label="Tutup"]') as HTMLElement).click()
    await vi.waitFor(() => expect(tombol('Isi laporan')).toHaveLength(1))
    tombol('Isi laporan')[0]!.click()
    await vi.waitFor(() => expect(tombol('Simpan dan tutup kasus')).toHaveLength(1))
    // Tidak ada "Tangani" kedua untuk kasus yang sudah ditangani.
    expect(panggilan).toEqual(['/api/v1/critical-cases/9003/acknowledge'])
    w.unmount()
  })

  it.each<Peran>(['ADMIN', 'ANALIS', 'KOORDINATOR'])('%s tidak mendapat "Tangani dan lapor" di daftar', async (peran) => {
    const w = await pasang(peran)
    expect(tombol('Tangani dan lapor')).toHaveLength(0)
    expect(tombol('Isi laporan')).toHaveLength(0)
    w.unmount()
  })
})
