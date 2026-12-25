// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { tautanWa, teksBalasan } from './balasan'

describe('tombol balas lewat WhatsApp', () => {
  it('menyusun teks awal tiap perintah, diakhiri spasi', () => {
    expect(teksBalasan('approve', 'A7K2')).toBe('SETUJU A7K2 ')
    expect(teksBalasan('rerun', 'A7K2')).toBe('ULANG A7K2 ')
    expect(teksBalasan('note', ' A7K2 ')).toBe('CATATAN A7K2 ')
    expect(teksBalasan('ack', 'A7K2')).toBe('TERIMA A7K2 ')
  })

  it('membentuk URL wa.me ke nomor LIS dengan teks ter-encode', () => {
    expect(tautanWa('6281200000000', 'SETUJU A7K2 ')).toBe('https://wa.me/6281200000000?text=SETUJU%20A7K2%20')
  })

  it('membuang + spasi dan tanda hubung dari nomor', () => {
    expect(tautanWa('+62 812-0000-0000', 'TERIMA A7K2 ')).toBe('https://wa.me/6281200000000?text=TERIMA%20A7K2%20')
  })

  it('meng-encode karakter khusus pada kode dan teks', () => {
    const url = new URL(tautanWa('6281200000000', 'CATATAN A&K? #1 '))
    expect(url.search).toBe('?text=CATATAN%20A%26K%3F%20%231%20')
    expect(url.searchParams.get('text')).toBe('CATATAN A&K? #1 ')
  })
})
