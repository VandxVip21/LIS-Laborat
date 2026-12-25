// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { berikutnya, bisaDiisi } from './navigasiKeyboard'

const b = (tipe_hasil: string, status: string) => ({ tipe_hasil, status })

describe('bisaDiisi', () => {
  it('menolak HITUNG dan hasil yang sudah diverifikasi/divalidasi', () => {
    expect(bisaDiisi(b('NUMERIK', 'KOSONG'))).toBe(true)
    expect(bisaDiisi(b('PILIHAN', 'DRAFT'))).toBe(true)
    expect(bisaDiisi(b('HITUNG', 'KOSONG'))).toBe(false)
    expect(bisaDiisi(b('NUMERIK', 'VERIFIKASI'))).toBe(false)
    expect(bisaDiisi(b('TEKS', 'VALIDASI'))).toBe(false)
  })
})

describe('berikutnya', () => {
  const daftar = [b('NUMERIK', 'DRAFT'), b('HITUNG', 'DRAFT'), b('NUMERIK', 'VERIFIKASI'), b('TEKS', 'KOSONG'), b('HITUNG', 'KOSONG')]
  it('melompati baris terkunci dan HITUNG', () => {
    expect(berikutnya(daftar, 0)).toBe(3)
  })
  it('berhenti di akhir dengan null', () => {
    expect(berikutnya(daftar, 3)).toBeNull()
    expect(berikutnya(daftar, 4)).toBeNull()
  })
  it('indeks -1 memberi baris pertama yang bisa diisi', () => {
    expect(berikutnya([b('HITUNG', 'KOSONG'), b('NUMERIK', 'KOSONG')], -1)).toBe(1)
  })
})
