// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { halamanAwal, menuUntuk } from './menu'

const nama = (peran: Parameters<typeof menuUntuk>[0]) =>
  menuUntuk(peran).map((g) => [g.judul, g.item.map((m) => m.nama)])

describe('menu per peran', () => {
  it('kasir melihat dashboard, registrasi dan daftar order', () => {
    expect(nama('KASIR')).toEqual([['Beranda', ['dashboard']], ['Pra-analitik', ['registrasi']], ['Pasca-analitik', ['order']]])
  })
  it('dokter PK tidak melihat kelompok pra-analitik dan administrasi', () => {
    expect(nama('DOKTER_PK')).toEqual([['Beranda', ['dashboard']], ['Analitik', ['qc', 'alat', 'hasil']],
      ['Pasca-analitik', ['order']], ['Mutu dan laporan', ['laporan']]])
  })
  it('admin melihat semua kelompok sesuai urutan alur kerja', () => {
    expect(menuUntuk('ADMIN').map((g) => g.judul)).toEqual(['Beranda', 'Pra-analitik', 'Analitik', 'Pasca-analitik', 'Mutu dan laporan',
      'Logistik lab', 'Administrasi'])
    expect(nama('ADMIN').at(-1)).toEqual(['Administrasi', ['master', 'users', 'pasien-ganda', 'pengaturan', 'audit']])
  })
  it('analis tidak melihat laporan manajemen; koordinator melihatnya', () => {
    expect(nama('ANALIS').map(([j]) => j)).not.toContain('Mutu dan laporan')
    expect(nama('KOORDINATOR')).toContainEqual(['Mutu dan laporan', ['laporan']])
  })
  it('semua peran yang menangani pasien melihat dashboard; logistik tidak', () => {
    for (const p of ['ADMIN', 'SAMPLING', 'ANALIS', 'DOKTER_PK', 'KASIR', 'KOORDINATOR'] as const) {
      expect(nama(p)[0]).toEqual(['Beranda', ['dashboard']])
    }
    expect(nama('LOGISTIK').flatMap(([, m]) => m)).not.toContain('dashboard')
  })
  it('tanpa sesi tidak ada menu', () => expect(menuUntuk(undefined)).toEqual([]))
  it('setiap item punya ikon', () => {
    for (const g of menuUntuk('ADMIN')) for (const m of g.item) expect(m.ikon).toBeTruthy()
  })
  it('halaman awal setelah login adalah dashboard, kecuali logistik ke inventory', () => {
    for (const p of ['ADMIN', 'SAMPLING', 'ANALIS', 'DOKTER_PK', 'KASIR', 'KOORDINATOR'] as const) {
      expect(halamanAwal(p)).toBe('dashboard')
    }
    expect(halamanAwal('LOGISTIK')).toBe('inventory')
  })
})
