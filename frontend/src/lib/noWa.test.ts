// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { periksaNoWa, samarkanNoWa } from './noWa'

/** Kasus yang sama dengan backend/tests/test_users_no_wa.py: aturan frontend dan backend harus identik. */
describe('periksaNoWa: normalisasi ke 62xxxxxxxxxx', () => {
  it.each([
    ['081234567890', '6281234567890'],
    ['+6281234567890', '6281234567890'],
    ['6281234567890', '6281234567890'],
    ['0812-3456-7890', '6281234567890'],
    ['+62 812-3456-7890', '6281234567890'],
    ['  0812 3456 789  ', '628123456789'],
    ['081234567', '6281234567'],
    ['628123456789012', '628123456789012'],
  ])('%s → %s', (masukan, tersimpan) => {
    expect(periksaNoWa(masukan)).toEqual({ ok: true, nomor: tersimpan })
  })

  it.each([null, undefined, '', '   '])('kosong (%j) boleh, disimpan null', (kosong) => {
    expect(periksaNoWa(kosong)).toEqual({ ok: true, nomor: null })
  })
})

describe('periksaNoWa: format salah dengan pesan yang sama dengan backend', () => {
  it.each([
    ['0812abc7890', 'hanya boleh berisi angka'],
    ['0812.3456.7890', 'hanya boleh berisi angka'],
    ['62+81234567890', 'hanya boleh berisi angka'],
    ['+1 202 555 0100', 'diawali 08, +62, atau 62'],
    ['+081234567890', 'diawali 08, +62, atau 62'],
    ['12345678901', 'diawali 08, +62, atau 62'],
    ['6208123456789', 'tidak diawali 0'],
    ['0062812345678', 'tidak diawali 0'],
    ['08123456', '10–15 digit'],
    ['6281234567890123', '10–15 digit'],
  ])('%s ditolak', (masukan, potongan) => {
    const h = periksaNoWa(masukan)
    expect(h.ok).toBe(false)
    if (!h.ok) {
      expect(h.pesan).toContain(potongan)
      expect(h.pesan).toMatch(/^No\. HP WhatsApp/)
      expect(h.pesan).toContain('Contoh: 0812xxxxxxxx.')
    }
  })

  it('menyebut jumlah digit yang salah, seperti backend', () => {
    const h = periksaNoWa('08123456')
    expect(h.ok || h.pesan).toBe('No. HP WhatsApp harus 10–15 digit dalam format 62 (sekarang 9 digit). Contoh: 0812xxxxxxxx.')
  })
})

describe('samarkanNoWa', () => {
  it('menyisakan empat digit depan dan tiga digit belakang, titik selalu lima', () => {
    expect(samarkanNoWa('628123456789')).toBe('6281•••••789')
    expect(samarkanNoWa('6281234567')).toBe('6281•••••567')
  })
  it('kosong menjadi null', () => {
    expect(samarkanNoWa(null)).toBeNull()
    expect(samarkanNoWa('')).toBeNull()
  })
})
