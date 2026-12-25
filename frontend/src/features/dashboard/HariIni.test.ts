import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { normalisasiLaporan, type LaporanDashboard } from '@/api/dashboard'
import { contohDashboard, type SkenarioDashboard } from '@/mocks/dashboard'
import HariIni from './HariIni.vue'

/** Kotak "Hari ini" dipasang sendiri (props saja), dengan data skenario mock yang sama dengan demo. */
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-24T08:00:00+07:00')) })
let w: VueWrapper | null = null
afterEach(() => { w?.unmount(); w = null; vi.useRealTimers() })

const laporan = (s: SkenarioDashboard): LaporanDashboard => normalisasiLaporan(contohDashboard(s).laporan)
type Props = InstanceType<typeof HariIni>['$props']
function pasang(ubah: Partial<Props> = {}) {
  w = mount(HariIni, { props: { laporan: laporan('dashboard_ramai'), status: 'siap', pesanGalat: '', ...ubah } })
  return w
}
const rapikan = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Teks tiap elemen anak dipisah spasi (label, nilai, keterangan adalah paragraf sendiri). */
const teks = (el: { element: Element }) => rapikan([...el.element.children].map((c) => c.textContent).join(' '))
const kotak = (wr: VueWrapper) => wr.findAll('.kotak').map(teks)

describe('hari ini', () => {
  it('h2 dan empat kotak (ramai)', () => {
    const wr = pasang()
    expect(rapikan(wr.get('h2').text())).toBe('Hari ini')
    expect(kotak(wr)).toEqual([
      'Order masuk 48 6 CITO',
      'TAT median 74 menit dari diterima lab sampai divalidasi 18 hasil divalidasi hari ini',
      'QC lulus 0 dari 2 2 belum diinput',
      'Nilai kritis 1 belum dilaporkan (semua tanggal)',
    ])
  })

  it('QC peringatan disebut, kotak QC bertanda peringatan', () => {
    const wr = pasang({ laporan: laporan('dashboard_banyak_kritis') })
    const qc = wr.get('[data-kotak="qc"]')
    expect(teks(qc)).toBe('QC lulus 2 dari 2 1 peringatan')
    expect(qc.classes()).toContain('nada-peringatan')
    expect(qc.find('svg').exists()).toBe(true) // ikon, tidak hanya warna
  })

  it('kritis.hari_ini dari backend: angka hari ini', () => {
    expect(teks(pasang({ laporan: laporan('dashboard_ramai_rinci') }).get('[data-kotak="kritis"]')))
      .toBe('Nilai kritis hari ini 3 2 sudah dilaporkan, 1 belum')
  })

  it('kosong: belum ada order, TAT menunggu hasil pertama, tanpa material QC', () => {
    expect(kotak(pasang({ laporan: laporan('dashboard_kosong') }))).toEqual([
      'Order masuk 0 Belum ada order hari ini',
      'TAT median Belum ada hasil menunggu hasil pertama divalidasi',
      'QC lulus Tidak ada Belum ada material QC aktif',
      'Nilai kritis 0 belum dilaporkan (semua tanggal)',
    ])
  })

  it('memuat: kerangka, aria-busy', () => {
    const wr = pasang({ laporan: null, status: 'memuat' })
    expect(wr.get('section').attributes('aria-busy')).toBe('true')
    expect(wr.find('.kerangka-muat').exists()).toBe(true)
    expect(wr.findAll('.kotak')).toHaveLength(0)
  })

  it('galat: pesan dan "Coba lagi"', async () => {
    const wr = pasang({ laporan: null, status: 'galat', pesanGalat: 'Server bermasalah.' })
    expect(rapikan(wr.text())).toContain('Gagal memuat bagian ini. Server bermasalah.')
    await wr.get('button').trigger('click')
    expect(wr.emitted('cobaLagi')).toHaveLength(1)
  })
})
