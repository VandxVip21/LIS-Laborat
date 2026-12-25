// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { keadaan, tampilkanPayload } from './alat'

describe('tampilkanPayload', () => {
  it('memecah record di CR dan menampakkan karakter kontrol', () => {
    expect(tampilkanPayload('H|\\^&\rR|1|^^^GLU|5\x17x\rL|1')).toBe('H|\\^&\nR|1|^^^GLU|5<ETB>x\nL|1')
  })
  it('CRLF tidak menghasilkan baris kosong', () => {
    expect(tampilkanPayload('MSH|^~\\&\r\nPID|1\r\n')).toBe('MSH|^~\\&\nPID|1')
  })
})

describe('keadaan', () => {
  const dasar = { aktif: true, layanan_hidup: true, status_koneksi: 'TERHUBUNG' as string | null }
  it('tersambung', () => expect(keadaan(dasar)).toEqual({ teks: 'Tersambung', nada: 'baik' }))
  it('menunggu alat menyambung', () => expect(keadaan({ ...dasar, status_koneksi: 'MENUNGGU' }).nada).toBe('netral'))
  it('layanan mati mengalahkan status terakhir', () =>
    expect(keadaan({ ...dasar, layanan_hidup: false })).toEqual({ teks: 'Layanan tidak berjalan', nada: 'awas' }))
  it('galat dan terputus', () => {
    expect(keadaan({ ...dasar, status_koneksi: 'GALAT' }).nada).toBe('buruk')
    expect(keadaan({ ...dasar, status_koneksi: 'TERPUTUS' }).nada).toBe('buruk')
  })
  it('alat nonaktif', () => expect(keadaan({ ...dasar, aktif: false }).teks).toBe('Nonaktif'))
})
