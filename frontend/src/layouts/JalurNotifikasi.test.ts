import { describe, expect, it } from 'vitest'
import { diHalamanTujuan, jumlahMuat, urutkan, type ButirNotifikasi } from './jalurNotifikasi'

const butir = (kunci: string, nada: ButirNotifikasi['nada']): ButirNotifikasi => ({ kunci, ringkas: kunci, kalimat: kunci, nada })

describe('jumlahMuat: berapa chip pertama yang muat dalam satu baris', () => {
  it('semua muat: semua tampil, tanpa tombol "+N lainnya"', () => {
    expect(jumlahMuat([100, 100, 100], 320, 80, 8)).toBe(3)
    expect(jumlahMuat([100, 100, 100], 316, 80, 8)).toBe(3)
  })

  it('tidak semua muat: sisakan tempat tombol "+N lainnya"', () => {
    // 100 + 8 + 100 + 8 + 80 = 296 <= 300; chip ketiga tidak muat lagi.
    expect(jumlahMuat([100, 100, 100], 300, 80, 8)).toBe(2)
    expect(jumlahMuat([100, 100, 100], 295, 80, 8)).toBe(1)
  })

  it('chip pertama pun tidak muat: nol chip, hanya tombol', () => {
    expect(jumlahMuat([300, 100], 250, 80, 8)).toBe(0)
  })

  it('tanpa ukuran (jsdom, lebar 0): semua dianggap muat', () => {
    expect(jumlahMuat([0, 0, 0], 0, 0, 0)).toBe(3)
    expect(jumlahMuat([], 0, 0, 0)).toBe(0)
  })
})

describe('urutkan: kritis lebih dulu, urutan asal dipertahankan', () => {
  it('butir kritis naik ke depan tanpa mengubah urutan di antara sesamanya', () => {
    const hasil = urutkan([butir('a', 'waspada'), butir('b', 'kritis'), butir('c', 'waspada'), butir('d', 'kritis')])
    expect(hasil.map((b) => b.kunci)).toEqual(['b', 'd', 'a', 'c'])
  })
})

describe('diHalamanTujuan: butir tidak diulang di halaman yang sudah menampilkan isinya', () => {
  it('nama rute sama dan query tujuan cocok', () => {
    expect(diHalamanTujuan({ name: 'alat' }, { name: 'alat', query: {} })).toBe(true)
    expect(diHalamanTujuan({ name: 'hasil', query: { tahap: 'revisi' } }, { name: 'hasil', query: { tahap: 'revisi' } })).toBe(true)
  })

  it('halaman lain atau tab lain: tetap tampil', () => {
    expect(diHalamanTujuan({ name: 'alat' }, { name: 'order', query: {} })).toBe(false)
    expect(diHalamanTujuan({ name: 'hasil', query: { tahap: 'revisi' } }, { name: 'hasil', query: { tahap: 'isi' } })).toBe(false)
  })

  it('Hasil tanpa ?tahap membuka tab Perlu diisi: dianggap tahap=isi', () => {
    expect(diHalamanTujuan({ name: 'hasil', query: { tahap: 'isi' } }, { name: 'hasil', query: {} })).toBe(true)
    expect(diHalamanTujuan({ name: 'hasil', query: { tahap: 'revisi' } }, { name: 'hasil', query: {} })).toBe(false)
  })

  it('butir tanpa tujuan (tombol aksi, info): tidak pernah disembunyikan', () => {
    expect(diHalamanTujuan(undefined, { name: 'alat', query: {} })).toBe(false)
  })
})
