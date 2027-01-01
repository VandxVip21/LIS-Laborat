// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { GalatApi } from '@/api/client'
import type { Decision, DoctorReply } from '@/api/types'
import { akhirDariGalat, akhirDariKeputusan, akhirDariTautan, bersihkanKode, hitungMundur, statusBalasan } from './alur'

describe('akhirDariTautan', () => {
  it('tautan aktif tidak berakhir; selain itu layar akhir yang sesuai', () => {
    expect(akhirDariTautan('active')).toBeNull()
    expect(akhirDariTautan('expired')).toEqual({ jenis: 'expired' })
    expect(akhirDariTautan('used')).toEqual({ jenis: 'used' })
    expect(akhirDariTautan('revoked')).toEqual({ jenis: 'revoked' })
  })
})

describe('akhirDariGalat', () => {
  const g = (status: number) => new GalatApi(status, 'pesan')

  it('gagal jaringan saat memuat tautan atau hasil: layar "Tidak bisa terhubung" dengan coba lagi', () => {
    expect(akhirDariGalat(g(0), 'tautan')).toEqual({ jenis: 'jaringan', pesan: 'pesan' })
    expect(akhirDariGalat(g(0), 'detail')).toEqual({ jenis: 'jaringan', pesan: 'pesan' })
  })

  it('401 setelah masuk berarti sesi habis; 401 di tautan ditangani di layar OTP', () => {
    expect(akhirDariGalat(g(401), 'detail')).toEqual({ jenis: 'sesi_habis' })
    expect(akhirDariGalat(g(401), 'tautan')).toBeNull()
  })

  it('404 tautan: tidak dikenal; 410: kedaluwarsa; galat lain bukan layar akhir', () => {
    expect(akhirDariGalat(g(404), 'tautan')).toEqual({ jenis: 'unknown' })
    expect(akhirDariGalat(g(410), 'tautan')).toEqual({ jenis: 'expired' })
    expect(akhirDariGalat(g(422), 'detail')).toBeNull()
    expect(akhirDariGalat(new Error('x'), 'detail')).toBeNull()
  })
})

describe('akhirDariKeputusan', () => {
  const k = (ubah: Partial<Decision>): Decision => ({ status: 'pending', by: null, at: null, is_self: false, ...ubah })

  it('belum diputuskan atau diputuskan dokter ini sendiri: tetap di halaman hasil', () => {
    expect(akhirDariKeputusan(k({}))).toBeNull()
    expect(akhirDariKeputusan(k({ status: 'approved', by: 'dr. Saya', at: '2026-12-21T12:42:00Z', is_self: true }))).toBeNull()
  })

  it('diputuskan orang lain: layar konflik dengan siapa dan kapan', () => {
    expect(akhirDariKeputusan(k({ status: 'approved', by: 'dr. Contoh Lain, Sp.PK', at: '2026-12-21T12:42:00Z' })))
      .toEqual({ jenis: 'conflict', oleh: 'dr. Contoh Lain, Sp.PK', pada: '2026-12-21T12:42:00Z' })
    expect(akhirDariKeputusan(k({ status: 'rerun_requested', by: null, at: null })))
      .toEqual({ jenis: 'conflict', oleh: 'dokter lain', pada: null })
  })
})

describe('statusBalasan', () => {
  const PADA = '2026-12-21T12:42:00Z' // 19.42 WIB
  const tunggu: Decision = { status: 'pending', by: null, at: null, is_self: false }
  const balas = (command: DoctorReply['command'], note: string | null = null, text = 'x'): DoctorReply =>
    ({ command, text, note, received_at: PADA, from_masked: '0812-****-7890' })

  it('belum ada balasan: menunggu balasan', () => {
    expect(statusBalasan({ decision: tunggu, doctor_reply: null })).toMatchObject({ nada: 'menunggu', judul: 'Menunggu balasan Anda' })
  })

  it('disetujui dengan dan tanpa catatan', () => {
    const k: Decision = { status: 'approved', by: 'dr. Saya', at: PADA, is_self: true }
    expect(statusBalasan({ decision: k, doctor_reply: balas('approve', 'Lanjut koreksi kalium.') }))
      .toEqual({ nada: 'baik', judul: 'Disetujui pukul 19.42', rincian: 'Catatan: Lanjut koreksi kalium.' })
    expect(statusBalasan({ decision: k, doctor_reply: balas('approve') }).rincian).toBeNull()
  })

  it('diminta ulang dengan alasan', () => {
    const k: Decision = { status: 'rerun_requested', by: 'dr. Saya', at: PADA, is_self: true }
    expect(statusBalasan({ decision: k, doctor_reply: balas('rerun', 'Curiga hemolisis.') }))
      .toEqual({ nada: 'ulang', judul: 'Diminta ulang pukul 19.42', rincian: 'Alasan: Curiga hemolisis.' })
  })

  it('balasan tidak dikenali menampilkan teks balasan dan arahan kirim ulang', () => {
    const s = statusBalasan({ decision: tunggu, doctor_reply: balas('unrecognized', null, 'oke nanti') })
    expect(s.nada).toBe('peringatan')
    expect(s.judul).toBe('Balasan tidak dikenali, silakan kirim ulang sesuai format')
    expect(s.rincian).toContain('oke nanti')
  })

  it('TERIMA dan CATATAN belum memutuskan: masih menunggu SETUJU atau ULANG', () => {
    expect(statusBalasan({ decision: tunggu, doctor_reply: balas('ack') }).rincian).toContain('SETUJU atau ULANG')
    expect(statusBalasan({ decision: tunggu, doctor_reply: balas('note', 'Cek ulang 6 jam.') }).rincian).toContain('Cek ulang 6 jam.')
  })
})

describe('bersihkanKode', () => {
  it('hanya angka, paling banyak 6 digit (tempelan "123 456" atau "Kode: 123456" tetap terbaca)', () => {
    expect(bersihkanKode('123 456')).toBe('123456')
    expect(bersihkanKode('Kode: 1234567')).toBe('123456')
    expect(bersihkanKode('abc')).toBe('')
  })
})

describe('hitungMundur', () => {
  it('menit:detik', () => {
    expect(hitungMundur(60)).toBe('1:00')
    expect(hitungMundur(59)).toBe('0:59')
    expect(hitungMundur(5)).toBe('0:05')
    expect(hitungMundur(-3)).toBe('0:00')
  })
})
