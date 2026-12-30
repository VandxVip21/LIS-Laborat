// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { jam, rupiah, tanggal, tanggalJam } from './format'

describe('format', () => {
  it('tanggal dari timestamp UTC ditampilkan WIB', () => {
    expect(tanggal('2026-12-11T17:30:00Z')).toBe('12-12-2026')
  })
  it('tanggal tanpa jam tidak bergeser zona', () => {
    expect(tanggal('1972-03-15')).toBe('15-03-1972')
  })
  it('jam WIB dengan titik', () => {
    expect(jam('2026-12-12T01:13:00Z')).toBe('08.13')
  })
  it('tanggal dan jam', () => {
    expect(tanggalJam('2026-12-12T01:13:00Z')).toBe('12-12-2026 08.13')
  })
  it('rupiah tanpa desimal', () => {
    expect(rupiah(85000)).toBe('Rp85.000')
    expect(rupiah('110000.00')).toBe('Rp110.000')
    expect(rupiah(0)).toBe('Rp0')
  })
  it('nilai kosong jadi tanda strip', () => {
    expect(tanggal(null)).toBe('-')
    expect(jam(undefined)).toBe('-')
  })
})
