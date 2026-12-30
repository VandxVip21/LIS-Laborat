import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { normalisasiLaporan, type LaporanDashboard } from '@/api/dashboard'
import type { Peran } from '@/api/tipe'
import { contohDashboard, type SkenarioDashboard } from '@/mocks/dashboard'
import AlurSampel from './AlurSampel.vue'

/** "Alur sampel" dipasang sendiri (props saja), dengan data skenario mock yang sama dengan demo. */
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-24T08:00:00+07:00')) })
let w: VueWrapper | null = null
afterEach(() => { w?.unmount(); w = null; vi.useRealTimers(); document.body.innerHTML = '' })

const laporan = (s: SkenarioDashboard): LaporanDashboard => normalisasiLaporan(contohDashboard(s).laporan)
type Props = InstanceType<typeof AlurSampel>['$props']
function pasang(ubah: Partial<Props> = {}, attachTo?: HTMLElement) {
  w = mount(AlurSampel, {
    props: { laporan: laporan('dashboard_ramai'), status: 'siap', pesanGalat: '', peran: 'ANALIS' as Peran, cadanganKemarin: null, ...ubah },
    global: { stubs: { RouterLink: RouterLinkStub } },
    attachTo,
  })
  return w
}
const rapikan = (s: string) => s.replace(/\s+/g, ' ').trim()
const tahap = (wr: VueWrapper) => wr.findAll('ol.alur > li')
/** Teks satu tahap: label, jumlah, dan tanda adalah elemen sendiri, dipisah spasi (penanda "Buka daftar" dites sendiri). */
const teksTahap = (li: { find: VueWrapper['find'] }) =>
  rapikan([...li.find('.isi-tahap').element.children].filter((c) => !c.classList.contains('buka')).map((c) => c.textContent).join(' '))
/** Penanda tetap tahap yang bisa diklik (tampil tanpa hover), atau null bila tidak ada. */
const penanda = (li: { find: VueWrapper['find'] }) => {
  const b = li.find('.buka')
  return b.exists() ? rapikan(b.text()) : null
}

describe('alur sampel', () => {
  it('h2 dan lima tahap berurutan dengan jumlah dan satuannya', () => {
    const wr = pasang()
    expect(rapikan(wr.get('h2').text())).toBe('Alur sampel, yang belum selesai')
    expect(tahap(wr).map(teksTahap)).toEqual([
      'Menunggu sampling 4 order', 'Belum diterima lab 7 tabung', 'Hasil belum diisi 12 order antrean terbanyak',
      'Menunggu verifikasi 5 order', 'Menunggu validasi dokter 3 order',
    ])
  })

  it('panah antartahap hanya hiasan (aria-hidden), empat buah', () => {
    const panah = pasang().findAll('.panah')
    expect(panah).toHaveLength(4)
    expect(panah.every((p) => p.attributes('aria-hidden') === 'true')).toBe(true)
  })

  it('tiap tahap tautan ke halamannya', () => {
    expect(tahap(pasang()).map((t) => t.getComponent(RouterLinkStub).props('to'))).toEqual([
      { name: 'sampling' }, { name: 'penerimaan' }, { name: 'hasil', query: { tahap: 'isi' } },
      { name: 'hasil', query: { tahap: 'verifikasi' } }, { name: 'hasil', query: { tahap: 'validasi' } },
    ])
  })

  it('tahap nol pudar dengan "tidak ada antrean"; seri ditandai di tahap paling awal', () => {
    const aman = tahap(pasang({ laporan: laporan('dashboard_aman') }))
    expect(aman[4].classes()).toContain('kosong')
    expect(teksTahap(aman[4])).toBe('Menunggu validasi dokter 0 tidak ada antrean')
    w!.unmount()
    const seri = tahap(pasang({ laporan: laporan('dashboard_banyak_kritis') }))
    expect(seri.filter((t) => t.classes().includes('terbanyak')).map((t) => t.attributes('data-tahap'))).toEqual(['isi'])
  })

  it('semua nol: tidak ada tahap yang ditandai terbanyak', () => {
    const t = tahap(pasang({ laporan: laporan('dashboard_kosong') }))
    expect(t.filter((x) => x.classes().includes('terbanyak'))).toHaveLength(0)
    expect(t.every((x) => x.classes().includes('kosong'))).toBe(true)
  })

  it('dokter PK: menunggu sampling dan belum diterima lab teks biasa, bukan tautan', () => {
    const t = tahap(pasang({ peran: 'DOKTER_PK' }))
    expect(t.map((x) => x.findComponent(RouterLinkStub).exists())).toEqual([false, false, true, true, true])
    expect(teksTahap(t[0])).toBe('Menunggu sampling 4 order')
  })

  it('tahap tautan punya penanda tetap "Buka daftar" (terlihat tanpa hover); tahap teks biasa tidak', () => {
    expect(tahap(pasang()).map(penanda)).toEqual(Array(5).fill('Buka daftar'))
    w!.unmount()
    expect(tahap(pasang({ peran: 'DOKTER_PK' })).map(penanda)).toEqual([null, null, 'Buka daftar', 'Buka daftar', 'Buka daftar'])
  })

  it('penanda ikut tahap nol: tahap kosong yang bisa dibuka tetap bertanda', () => {
    const t = tahap(pasang({ laporan: laporan('dashboard_aman') }))
    expect(t[4].classes()).toContain('kosong')
    expect(penanda(t[4])).toBe('Buka daftar')
  })
})

describe('baris kecil', () => {
  const butir = (wr: VueWrapper) => wr.findAll('ul.baris-kecil > li')

  it('tabung ditolak, revisi belum disampaikan, pasien kemarin: label dan angka sebagai tautan', () => {
    const b = butir(pasang({ cadanganKemarin: 3 }))
    expect(b.map((x) => rapikan(x.text()))).toEqual([
      'Tabung ditolak, kemarin dan hari ini 2', 'Revisi belum disampaikan ke pengirim 1', 'Pasien order kemarin yang belum selesai 3',
    ])
    expect(b[0].getComponent(RouterLinkStub).props('to')).toEqual({ name: 'sampling' })
    expect(b[1].getComponent(RouterLinkStub).props('to')).toEqual({ name: 'hasil', query: { tahap: 'revisi' } })
    expect(b[2].get('a').attributes('href')).toBe('#pasien-belum-selesai')
  })

  it('revisi belum disampaikan menggantikan butir banner itu (penanda kesetaraan) selama ada isinya', () => {
    expect(butir(pasang())[1].attributes('data-isi-banner')).toBe('revisi_belum_disampaikan')
    w!.unmount()
    expect(butir(pasang({ laporan: laporan('dashboard_aman') }))[1].attributes('data-isi-banner')).toBeUndefined()
  })

  it('angka pasien kemarin dari backend didahulukan; belum diketahui: "lihat daftar"', () => {
    expect(rapikan(butir(pasang({ laporan: laporan('dashboard_ramai_rinci'), cadanganKemarin: 9 }))[2].text())).toContain('selesai 2')
    w!.unmount()
    expect(rapikan(butir(pasang())[2].text())).toBe('Pasien order kemarin yang belum selesai lihat daftar')
  })

  it('angka pasien kemarin melompat ke panel serah terima dan memindahkan fokus ke sana', async () => {
    const panel = document.createElement('section')
    panel.id = 'pasien-belum-selesai'
    panel.tabIndex = -1
    document.body.appendChild(panel)
    const wr = pasang({ cadanganKemarin: 3 }, document.body.appendChild(document.createElement('div')))
    await butir(wr)[2].get('a').trigger('click')
    expect(document.activeElement).toBe(panel)
  })
})

describe('memuat dan galat', () => {
  it('memuat: kerangka, aria-busy', () => {
    const wr = pasang({ laporan: null, status: 'memuat' })
    expect(wr.get('section').attributes('aria-busy')).toBe('true')
    expect(wr.find('.kerangka-muat').exists()).toBe(true)
    expect(wr.find('ol.alur').exists()).toBe(false)
  })

  it('galat: pesan dan "Coba lagi"', async () => {
    const wr = pasang({ laporan: null, status: 'galat', pesanGalat: 'Server bermasalah.' })
    expect(rapikan(wr.text())).toContain('Gagal memuat bagian ini. Server bermasalah.')
    await wr.get('button').trigger('click')
    expect(wr.emitted('cobaLagi')).toHaveLength(1)
  })
})
