// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { OrderRingkas } from '@/api/tipe'
import { belumSelesaiKemarin, kelompokkan, lamaMenunggu, tanggalSerahTerima } from './serahTerima'

let urut = 0
function order(status: string, ubah: Partial<OrderRingkas> = {}): OrderRingkas {
  urut += 1
  return {
    id: urut, no_lab: `L${urut}`, status, prioritas: 'RUTIN', tgl_order: '2026-12-19T01:00:00Z', pasien_nama: `Pasien ${urut}`,
    no_rm: `RM${urut}`, unit_nama: null, pemeriksaan: 'GDS', lunas: true, ...ubah,
  }
}
const kunci = (g: ReturnType<typeof kelompokkan>) => g.map((x) => [x.kunci, x.milikSaya, x.order.map((o) => o.no_lab)])

describe('tanggalSerahTerima', () => {
  it('mengambil kemarin dan hari ini menurut jam WIB', () => {
    // 19 Des 18.30 UTC = 20 Des 01.30 WIB: shift malam sudah lewat tengah malam.
    expect(tanggalSerahTerima(new Date('2026-12-19T18:30:00Z'))).toEqual(['2026-12-19', '2026-12-20'])
  })
  it('melewati pergantian bulan dan tahun', () => {
    expect(tanggalSerahTerima(new Date('2027-01-01T03:00:00Z'))).toEqual(['2026-12-31', '2027-01-01'])
  })
})

describe('belumSelesaiKemarin', () => {
  const KEMARIN = '2026-12-19'
  const jamKemarin = { tgl_order: '2026-12-19T02:00:00Z' }

  it('order kemarin (WIB) yang belum selesai dan tidak batal, order yang sama terbawa dua kali dihitung sekali', () => {
    const kemarin = order('PROSES', { tgl_order: '2026-12-18T18:00:00Z' }) // 19 Des 01.00 WIB
    const data = [
      kemarin, kemarin, order('ORDER', { tgl_order: '2026-12-19T10:00:00Z' }),
      order('SELESAI', jamKemarin), order('BATAL', jamKemarin),
      order('ORDER', { tgl_order: '2026-12-19T17:30:00Z' }), // 20 Des 00.30 WIB: hari ini
    ]
    expect(belumSelesaiKemarin(data, KEMARIN)).toBe(2)
  })
  it('menghitung pasien, bukan order: dua order kemarin dengan No. RM yang sama dihitung satu', () => {
    const data = [
      order('PROSES', { ...jamKemarin, no_rm: '000123' }), order('ORDER', { ...jamKemarin, no_rm: '000123' }),
      order('DITERIMA', { ...jamKemarin, no_rm: '000456' }),
    ]
    expect(belumSelesaiKemarin(data, KEMARIN)).toBe(2)
  })
  it('No. RM dibandingkan tanpa spasi di tepi', () => {
    const data = [order('PROSES', { ...jamKemarin, no_rm: '000123' }), order('ORDER', { ...jamKemarin, no_rm: ' 000123 ' })]
    expect(belumSelesaiKemarin(data, KEMARIN)).toBe(1)
  })
  it('pasien yang order kemarinnya sudah selesai tidak dihitung walau punya order lain hari ini', () => {
    const data = [
      order('SELESAI', { ...jamKemarin, no_rm: '000123' }),
      order('ORDER', { tgl_order: '2026-12-20T02:00:00Z', no_rm: '000123' }),
    ]
    expect(belumSelesaiKemarin(data, KEMARIN)).toBe(0)
  })
  it('order tanpa No. RM dihitung satu per satu, tidak digabung satu sama lain', () => {
    const tanpaRm = { ...order('PROSES', jamKemarin), no_rm: undefined } as unknown as OrderRingkas
    const data = [
      order('PROSES', { ...jamKemarin, no_rm: '' }), order('ORDER', { ...jamKemarin, no_rm: '   ' }), tanpaRm, tanpaRm,
      order('DITERIMA', { ...jamKemarin, no_rm: '000123' }),
    ]
    expect(belumSelesaiKemarin(data, KEMARIN)).toBe(4)
  })
})

describe('lamaMenunggu', () => {
  const kini = new Date('2026-12-19T10:00:00Z')
  it('di bawah satu jam ditulis dalam menit', () => expect(lamaMenunggu('2026-12-19T09:35:00Z', kini)).toBe('25 menit'))
  it('satu jam ke atas ditulis jam dan menit', () => expect(lamaMenunggu('2026-12-19T07:55:00Z', kini)).toBe('2 j 5 m'))
  it('lebih dari sehari tetap dalam jam', () => expect(lamaMenunggu('2026-12-18T08:00:00Z', kini)).toBe('26 j 0 m'))
  it('jam komputer di belakang server tidak menghasilkan angka negatif', () =>
    expect(lamaMenunggu('2026-12-19T10:03:00Z', kini)).toBe('0 menit'))
})

describe('kelompokkan', () => {
  it('order selesai dan batal tidak ikut; tahap kosong tidak ditampilkan', () => {
    const g = kelompokkan([order('SELESAI'), order('BATAL'), order('PROSES', { no_lab: 'P' })], 'ADMIN')
    expect(kunci(g)).toEqual([['proses', false, ['P']]])
  })
  it('urutan tahap mengikuti alur kerja untuk admin', () => {
    const g = kelompokkan([order('VERIFIKASI'), order('PROSES'), order('DITERIMA'), order('SAMPLING'), order('ORDER')], 'ADMIN')
    expect(g.map((x) => x.kunci)).toEqual(['sampling', 'penerimaan', 'isi', 'proses', 'validasi'])
    expect(g.every((x) => !x.milikSaya)).toBe(true)
  })
  it('tahap milik peran yang login tampil paling atas dan ditandai', () => {
    const data = [order('ORDER'), order('SAMPLING'), order('DITERIMA'), order('PROSES'), order('VERIFIKASI')]
    expect(kelompokkan(data, 'SAMPLING').map((x) => [x.kunci, x.milikSaya])).toEqual([
      ['sampling', true], ['penerimaan', false], ['isi', false], ['proses', false], ['validasi', false]])
    expect(kelompokkan(data, 'ANALIS').map((x) => [x.kunci, x.milikSaya])).toEqual([
      ['penerimaan', true], ['isi', true], ['proses', true], ['sampling', false], ['validasi', false]])
    expect(kelompokkan(data, 'DOKTER_PK').map((x) => [x.kunci, x.milikSaya])).toEqual([
      ['validasi', true], ['sampling', false], ['penerimaan', false], ['isi', false], ['proses', false]])
  })
  it('koordinator mendapat tahap yang sama dengan analis', () => {
    const data = [order('ORDER'), order('PROSES')]
    expect(kunci(kelompokkan(data, 'KOORDINATOR'))).toEqual(kunci(kelompokkan(data, 'ANALIS')))
  })
  it('kasir melihat order belum lunas paling atas, termasuk yang sudah selesai, tetapi bukan yang batal', () => {
    const g = kelompokkan([
      order('SELESAI', { no_lab: 'S', lunas: false }), order('BATAL', { no_lab: 'B', lunas: false }),
      order('PROSES', { no_lab: 'P', lunas: false }), order('ORDER', { no_lab: 'O' }),
    ], 'KASIR')
    expect(kunci(g)).toEqual([['lunas', true, ['S', 'P']], ['sampling', false, ['O']], ['proses', false, ['P']]])
  })
  it('kelompok belum lunas hanya untuk kasir', () => {
    expect(kelompokkan([order('PROSES', { lunas: false })], 'ADMIN').map((x) => x.kunci)).toEqual(['proses'])
  })
  it('dalam satu tahap: CITO dulu, lalu yang paling lama menunggu', () => {
    const g = kelompokkan([
      order('PROSES', { no_lab: 'baru', tgl_order: '2026-12-19T05:00:00Z' }),
      order('PROSES', { no_lab: 'lama', tgl_order: '2026-12-18T20:00:00Z' }),
      order('PROSES', { no_lab: 'cito', prioritas: 'CITO', tgl_order: '2026-12-19T06:00:00Z' }),
    ], 'ADMIN')
    expect(g[0]!.order.map((o) => o.no_lab)).toEqual(['cito', 'lama', 'baru'])
  })
  it('order yang muncul di dua tanggal hanya dihitung sekali', () => {
    const o = order('PROSES')
    expect(kelompokkan([o, { ...o }], 'ADMIN')[0]!.order).toHaveLength(1)
  })
  it('status yang belum dikenal tetap tampil supaya tidak ada pasien yang terlewat', () => {
    expect(kunci(kelompokkan([order('VALIDASI', { no_lab: 'V' })], 'ADMIN'))).toEqual([['lain', false, ['V']]])
  })
})
