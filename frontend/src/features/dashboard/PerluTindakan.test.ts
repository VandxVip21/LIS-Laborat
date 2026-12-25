import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { normalisasiLaporan } from '@/api/dashboard'
import type { Peran } from '@/api/tipe'
import { contohDashboard, type SkenarioDashboard } from '@/mocks/dashboard'
import PerluTindakan from './PerluTindakan.vue'
import { itemPerluTindakan, type ItemTindakan } from './logika'

/**
 * "Perlu tindakan sekarang" dipasang sendiri (props saja, tanpa MSW dan vue-query). Item disusun dari data skenario
 * mock yang sama dengan demo. Jam dipalsukan hanya supaya data mock (tanggal, menit) tetap.
 */
const TERAKHIR = new Date('2026-12-24T08:00:00+07:00')
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(TERAKHIR) })

let w: VueWrapper | null = null
afterEach(() => { w?.unmount(); w = null; vi.useRealTimers() })

function item(s: SkenarioDashboard, peran: Peran = 'ANALIS'): ItemTindakan[] {
  const c = contohDashboard(s)
  return itemPerluTindakan({ laporan: normalisasiLaporan(c.laporan), alat: c.alat, qc: c.qc, peran, kritisWa: false })
}
type Props = InstanceType<typeof PerluTindakan>['$props']
function pasang(ubah: Partial<Props> = {}) {
  w = mount(PerluTindakan, {
    props: { item: item('dashboard_ramai'), status: 'siap', pesanGalat: '', gagalPerbarui: false, terakhir: TERAKHIR, ...ubah },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
  return w
}
const rapikan = (s: string) => s.replace(/\s+/g, ' ').trim()
const judulItem = (wr: VueWrapper) => wr.findAll('.item h3').map((h) => rapikan(h.text()))
const tombolCobaLagi = (wr: VueWrapper) => wr.findAll('button').filter((b) => rapikan(b.text()) === 'Coba lagi')

describe('isi', () => {
  it('h2 bagian ini', () => {
    expect(rapikan(pasang().get('h2').text())).toBe('Perlu tindakan sekarang')
  })

  it('ramai: urut prioritas, kritis lewat batas merah dengan tombol "Laporkan sekarang"', () => {
    const wr = pasang()
    expect(judulItem(wr)).toEqual(['Nilai kritis belum dilaporkan', 'Layanan interfacing tidak berjalan', 'QC hari ini: 2 belum diinput'])
    const kritis = wr.findAll('.item')[0]
    expect(kritis.classes()).toContain('kritis')
    expect(kritis.attributes('data-jenis')).toBe('kritis_terlambat')
    expect(rapikan(kritis.text())).toContain('Detail belum tersedia')
    expect(rapikan(kritis.text())).toContain('Sudah lewat batas lapor 30 menit.')
    const tombol = kritis.getComponent(RouterLinkStub)
    expect(rapikan(tombol.text())).toBe('Laporkan sekarang')
    expect(tombol.classes()).toContain('utama')
  })

  it('rincian kritis memuat no. RM, tanpa nama pasien', () => {
    const teks = rapikan(pasang({ item: item('dashboard_ramai_rinci') }).text())
    expect(teks).toContain('Nilai kritis Kalium belum dilaporkan, sudah 42 menit')
    expect(teks).toContain('Kalium 6,8 mmol/L, RM 00-12-34, ruang ICU, 42 menit (lewat batas)')
    expect(teks).not.toContain('Detail belum tersedia')
  })

  it('layanan mati: jumlah alat, isi manual, status alat tidak pasti, tombol Buka Alat lab', () => {
    const butir = pasang().findAll('.item')[1]
    expect(butir.attributes('data-jenis')).toBe('layanan_mati')
    expect(rapikan(butir.text())).toContain('5 alat terdampak. Sementara, hasil bisa diisi manual.')
    expect(rapikan(butir.text())).toContain('Status alat tidak bisa dipastikan sampai layanan dinyalakan.')
    expect(butir.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'alat' })
  })

  it('QC: rincian test, kontrol, level, alat', () => {
    expect(pasang().findAll('.item')[2].findAll('li').map((l) => rapikan(l.text()))).toEqual([
      'Glukosa, Kontrol Kimia Level 1 (Kimia 01): belum diinput',
      'Glukosa, Kontrol Kimia Level 2 (Kimia 01): belum diinput',
    ])
  })

  it('admin: tombol nilai kritis "Lihat", bukan tombol merah', () => {
    const tombol = pasang({ item: item('dashboard_ramai', 'ADMIN') }).findAll('.item')[0].getComponent(RouterLinkStub)
    expect(rapikan(tombol.text())).toBe('Lihat')
    expect(tombol.classes()).not.toContain('utama')
  })

  it('banyak kritis: satu item gabungan', () => {
    expect(judulItem(pasang({ item: item('dashboard_banyak_kritis') }))).toEqual(['3 nilai kritis belum dilaporkan'])
  })

  it('/alat/status gagal: item lain tetap tampil, alat terputus terbaca dari laporan', () => {
    expect(judulItem(pasang({ item: item('dashboard_galat_sebagian') })))
      .toEqual(['Nilai kritis belum dilaporkan', 'Alat Kimia 01 terputus'])
  })

  it('aman: satu kotak hijau "Tidak ada yang perlu ditindak"', () => {
    const wr = pasang({ item: item('dashboard_aman') })
    expect(wr.findAll('.item')).toHaveLength(0)
    expect(rapikan(wr.get('.aman').text())).toContain('Tidak ada yang perlu ditindak')
  })
})

describe('memuat, galat, pembaruan', () => {
  it('memuat pertama kali: kerangka, bukan pesan kosong', () => {
    const wr = pasang({ item: [], status: 'memuat', terakhir: null })
    expect(wr.get('section').attributes('aria-busy')).toBe('true')
    expect(wr.find('.kerangka-muat').exists()).toBe(true)
    expect(wr.find('.aman').exists()).toBe(false)
  })

  it('gagal dimuat: pesan dan "Coba lagi" yang meminta muat ulang', async () => {
    const wr = pasang({ item: [], status: 'galat', pesanGalat: 'Server bermasalah.', terakhir: null })
    expect(rapikan(wr.text())).toContain('Gagal memuat bagian ini. Server bermasalah.')
    expect(wr.find('.item').exists()).toBe(false)
    await tombolCobaLagi(wr)[0].trigger('click')
    expect(wr.emitted('cobaLagi')).toHaveLength(1)
  })

  it('pembaruan di latar gagal: data lama tetap tampil dengan jam datanya dan "Coba lagi"', async () => {
    const wr = pasang({ gagalPerbarui: true })
    expect(judulItem(wr)).toHaveLength(3)
    expect(wr.find('.kerangka-muat').exists()).toBe(false)
    expect(rapikan(wr.get('.catatan-galat').text())).toContain('Gagal memperbarui. Menampilkan data pukul 08.00.')
    await tombolCobaLagi(wr)[0].trigger('click')
    expect(wr.emitted('cobaLagi')).toHaveLength(1)
  })

  it('perubahan diumumkan lewat aria-live="polite", tidak saat pertama dimuat', async () => {
    const wr = pasang({ item: [], status: 'memuat', terakhir: null })
    const live = wr.get('[aria-live="polite"]')
    await wr.setProps({ item: item('dashboard_aman'), status: 'siap' })
    expect(rapikan(live.text())).toBe('')
    await wr.setProps({ item: item('dashboard_banyak_kritis') })
    expect(rapikan(live.text())).toBe('Perlu tindakan diperbarui: 1 hal. 3 nilai kritis belum dilaporkan.')
    await wr.setProps({ item: item('dashboard_aman') })
    expect(rapikan(live.text())).toBe('Perlu tindakan diperbarui: tidak ada yang perlu ditindak.')
  })
})
