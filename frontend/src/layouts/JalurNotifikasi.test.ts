import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import JalurNotifikasi from './JalurNotifikasi.vue'
import type { ButirNotifikasi } from './jalurNotifikasi'

/**
 * Jalur notifikasi satu baris (audit tata letak T-01). jsdom tidak menghitung tata letak, jadi lebar wadah dan chip
 * dipalsukan: wadah 300 px, tiap chip 120 px, tombol "+N lainnya" 80 px. Dengan itu hanya satu chip yang muat.
 */
const BUTIR: ButirNotifikasi[] = [
  { kunci: 'a', ringkas: 'Nilai kritis terlambat (1)', kalimat: '1 nilai kritis belum dilaporkan lebih dari 30 menit', nada: 'kritis',
    ke: { name: 'hasil', query: { tahap: 'isi' } }, isi: 'kritis_terlambat' },
  { kunci: 'b', ringkas: 'Layanan alat mati', kalimat: 'Layanan alat tidak berjalan: hasil dari analyzer tidak masuk ke LIS', nada: 'kritis',
    ke: { name: 'alat' }, isi: 'layanan_alat_mati' },
  { kunci: 'c', ringkas: 'Laporan kritis belum disimpan (2)', kalimat: '2 laporan nilai kritis belum disimpan. Lanjutkan', nada: 'kritis' },
  { kunci: 'd', ringkas: 'Koreksi belum disampaikan (2)', kalimat: '2 koreksi hasil belum disampaikan ke pengirim', nada: 'waspada',
    ke: { name: 'hasil', query: { tahap: 'revisi' } }, isi: 'revisi_belum_disampaikan' },
]

let w: VueWrapper | null = null
afterEach(() => { w?.unmount(); w = null; vi.restoreAllMocks(); document.body.innerHTML = '' })

async function pasang(butir: ButirNotifikasi[], lebar: number | null) {
  if (lebar !== null) {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(lebar)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { width: this.matches('[data-ukur="lainnya"]') ? 80 : 120 } as DOMRect
    })
  }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', name: 'lain', component: { render: () => null } }] })
  await router.push('/lain')
  w = mount(JalurNotifikasi, { props: { butir }, global: { plugins: [router], stubs: { RouterLink: RouterLinkStub } }, attachTo: document.body })
  await flushPromises()
  return w
}
const rapikan = (s: string) => s.replace(/\s+/g, ' ').trim()
const tampak = (wr: VueWrapper) => wr.findAll('.eskalasi .chip').filter((c) => c.attributes('hidden') === undefined)

describe('semua muat', () => {
  it('semua chip tampil, tanpa tombol "+N lainnya"; tiap chip membawa kalimat lengkap', async () => {
    const wr = await pasang(BUTIR, null)
    expect(tampak(wr)).toHaveLength(4)
    expect(wr.find('.eskalasi .lainnya').exists()).toBe(false)
    expect(wr.find('.eskalasi').attributes('role')).toBe('alert')
    expect(wr.findAll('.eskalasi .chip .ringkas').map((c) => c.text())).toEqual(BUTIR.map((b) => b.ringkas))
    expect(wr.findAll('.eskalasi .chip .sr').map((c) => rapikan(c.text()))).toEqual(BUTIR.map((b) => `: ${b.kalimat}`))
    expect(wr.findAll('.eskalasi .chip').map((c) => c.attributes('title'))).toEqual(BUTIR.map((b) => b.kalimat))
    expect(wr.findAll('.eskalasi [data-isi]').map((c) => c.attributes('data-isi')))
      .toEqual(['kritis_terlambat', 'layanan_alat_mati', 'revisi_belum_disampaikan'])
  })

  it('chip bertautan mengarah ke tujuannya; chip tanpa tujuan dengan aksi adalah tombol', async () => {
    const aksi = vi.fn()
    const wr = await pasang([BUTIR[0]!, { ...BUTIR[2]!, aksi }], null)
    expect(wr.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'hasil', query: { tahap: 'isi' } })
    const tombol = wr.find('.eskalasi button.chip')
    expect(rapikan(tombol.text())).toContain('2 laporan nilai kritis belum disimpan')
    await tombol.trigger('click')
    expect(aksi).toHaveBeenCalledOnce()
  })

  it('tanpa butir: jalur tidak dirender sama sekali', async () => {
    const wr = await pasang([], null)
    expect(wr.find('.eskalasi').exists()).toBe(false)
  })
})

describe('tidak semua muat dalam satu baris', () => {
  it('chip yang tidak muat disembunyikan dan dihitung di "+N lainnya"', async () => {
    const wr = await pasang(BUTIR, 300)
    expect(tampak(wr).map((c) => c.find('.ringkas').text())).toEqual(['Nilai kritis terlambat (1)'])
    const lainnya = wr.find('.eskalasi .lainnya')
    expect(lainnya.text()).toBe('+3 lainnya')
    expect(lainnya.attributes('aria-expanded')).toBe('false')
    // Chip tersembunyi tetap ada di DOM (data-isi lengkap), hanya tidak tampil.
    expect(wr.findAll('.eskalasi [data-isi]')).toHaveLength(3)
  })

  it('"+N lainnya" membuka daftar lengkap semua kalimat; Esc menutup dan fokus kembali ke tombol', async () => {
    const wr = await pasang(BUTIR, 300)
    const lainnya = wr.find('.eskalasi .lainnya')
    await lainnya.trigger('click')
    expect(lainnya.attributes('aria-expanded')).toBe('true')
    expect(lainnya.attributes('aria-controls')).toBe('daftar-notifikasi')
    const daftar = wr.find('#daftar-notifikasi')
    expect(daftar.findAll('li').map((li) => rapikan(li.text()))).toEqual(BUTIR.map((b) => b.kalimat))
    await daftar.find('li').trigger('keydown', { key: 'Escape' })
    expect(wr.find('#daftar-notifikasi').exists()).toBe(false)
    expect(document.activeElement).toBe(lainnya.element)
  })

  it('klik di luar menutup daftar lengkap', async () => {
    const wr = await pasang(BUTIR, 300)
    await wr.find('.eskalasi .lainnya').trigger('click')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(wr.find('#daftar-notifikasi').exists()).toBe(false)
  })

  it('chip pertama pun tidak muat: hanya tombol jumlah peringatan', async () => {
    const wr = await pasang(BUTIR, 100)
    expect(tampak(wr)).toHaveLength(0)
    expect(wr.find('.eskalasi .lainnya').text()).toBe('4 peringatan')
  })
})
