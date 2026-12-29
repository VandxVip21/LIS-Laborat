import { describe, expect, it } from 'vitest'
import { LEBAR, lebarGulir } from './tabel'

describe('lebarGulir', () => {
  it('menjumlah kolom berlebar tetap dan memberi tiap kolom melar lebar minimumnya', () => {
    expect(lebarGulir([90, undefined, 72, LEBAR.aksiUbah], 200)).toBe(90 + 200 + 72 + 80)
  })

  it('kolom melar bawaannya 180 px', () => {
    expect(lebarGulir([undefined, undefined, 100])).toBe(180 + 180 + 100)
  })

  it('tabel tanpa kolom: 0', () => {
    expect(lebarGulir([])).toBe(0)
  })
})

describe('LEBAR', () => {
  it('kolom Ya/Tidak lebih sempit dari 80 px, kolom aksi satu tombol 80 px', () => {
    expect(LEBAR.yaTidak).toBeLessThan(80)
    expect(LEBAR.aksiUbah).toBe(80)
  })
})
