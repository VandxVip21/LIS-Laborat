import { describe, expect, it } from 'vitest'
import { halamanAwal, menuUntuk } from './menu'

const nama = (peran: Parameters<typeof menuUntuk>[0]) =>
  menuUntuk(peran).map((g) => [g.judul, g.item.map((m) => m.nama)])

describe('menu per peran', () => {
  it('kasir hanya melihat registrasi dan daftar order', () => {
    expect(nama('KASIR')).toEqual([['Pra-analitik', ['registrasi']], ['Pasca-analitik', ['order']]])
  })
  it('dokter PK tidak melihat kelompok pra-analitik dan administrasi', () => {
    expect(nama('DOKTER_PK')).toEqual([['Analitik', ['qc', 'alat', 'hasil']], ['Pasca-analitik', ['order']],
      ['Mutu dan laporan', ['dashboard', 'laporan']]])
  })
  it('admin melihat semua kelompok sesuai urutan alur kerja', () => {
    expect(menuUntuk('ADMIN').map((g) => g.judul)).toEqual(['Pra-analitik', 'Analitik', 'Pasca-analitik', 'Mutu dan laporan',
      'Logistik lab', 'Administrasi'])
    expect(nama('ADMIN').at(-1)).toEqual(['Administrasi', ['master', 'users', 'pasien-ganda', 'pengaturan', 'audit']])
  })
  it('analis melihat dashboard tetapi tidak laporan manajemen; koordinator melihat keduanya', () => {
    expect(nama('ANALIS')).toContainEqual(['Mutu dan laporan', ['dashboard']])
    expect(nama('KOORDINATOR')).toContainEqual(['Mutu dan laporan', ['dashboard', 'laporan']])
  })
  it('tanpa sesi tidak ada menu', () => expect(menuUntuk(undefined)).toEqual([]))
  it('setiap item punya ikon', () => {
    for (const g of menuUntuk('ADMIN')) for (const m of g.item) expect(m.ikon).toBeTruthy()
  })
  it('halaman awal tiap peran tidak berubah', () => {
    expect(halamanAwal('ANALIS')).toBe('registrasi')
    expect(halamanAwal('DOKTER_PK')).toBe('qc')
    expect(halamanAwal('KASIR')).toBe('registrasi')
    expect(halamanAwal('SAMPLING')).toBe('registrasi')
  })
})
