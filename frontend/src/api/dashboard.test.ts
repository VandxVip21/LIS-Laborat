// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { normalisasiLaporan } from './dashboard'

/** Bentuk `GET /laporan/dashboard` backend sekarang (lis/services/laporan.py, dashboard()). */
const mentah = () => ({
  tanggal: '2026-12-24',
  order: { total: 48, cito: 6, batal: 1 },
  antrean: { sampling: 4, penerimaan: 7, isi: 12, verifikasi: 5, validasi: 3 },
  kritis: { belum_lapor: 1, terlambat: 1, batas_menit: 30 },
  revisi_belum_disampaikan: 1,
  tat: { jumlah: 18, median_menit: 74 },
  qc: { material: 2, diterima: 0, peringatan: 0, ditolak: 0, belum: 2 },
  alat: [{ id: 101, nama: 'Imunologi 01', status_koneksi: 'TERHUBUNG', hidup: true, perlu_tindakan: 0 }],
  layanan_alat_mati: false,
  tolak: 2,
})

describe('adapter /laporan/dashboard', () => {
  it('bentuk backend sekarang: kolom usulan bernilai null (belum tersedia)', () => {
    const l = normalisasiLaporan(mentah())
    expect(l.kritis).toEqual({ belum_lapor: 1, terlambat: 1, batas_menit: 30, belum_lapor_daftar: null, hari_ini: null })
    expect(l.pasien_belum_selesai_kemarin).toBeNull()
    expect(l.antrean.isi).toBe(12)
    expect(l.alat[0].nama).toBe('Imunologi 01')
  })

  it('kolom usulan dipakai bila backend sudah mengirimnya, tanpa perubahan frontend', () => {
    const l = normalisasiLaporan({
      ...mentah(),
      kritis: {
        belum_lapor: 1, terlambat: 1, batas_menit: 30, hari_ini: { jumlah: 4, dilaporkan: 3 },
        belum_lapor_daftar: [{ hasil_id: 9, order_id: 501, kode: 'K', nama: 'Kalium', nilai: '6,8', satuan: 'mmol/L',
          no_rm: '00-12-34', ruang: 'ICU', input_at: '2026-12-24T01:18:00Z', menit: 42, terlambat: true }],
      },
      pasien_belum_selesai_kemarin: 3,
    })
    expect(l.kritis.hari_ini).toEqual({ jumlah: 4, dilaporkan: 3 })
    expect(l.kritis.belum_lapor_daftar).toEqual([{ hasil_id: 9, order_id: 501, kode: 'K', nama: 'Kalium', nilai: '6,8',
      satuan: 'mmol/L', no_rm: '00-12-34', ruang: 'ICU', input_at: '2026-12-24T01:18:00Z', menit: 42, terlambat: true }])
    expect(l.pasien_belum_selesai_kemarin).toBe(3)
  })

  it('rincian kritis: no. RM disalin, nama pasien dan NIK yang ikut terkirim dibuang', () => {
    const l = normalisasiLaporan({
      ...mentah(),
      kritis: { belum_lapor: 1, terlambat: 0, batas_menit: 30, belum_lapor_daftar: [{
        hasil_id: 9, order_id: 501, kode: 'K', nama: 'Kalium', nilai: '6,8', satuan: null, ruang: null, menit: 5,
        terlambat: false, pasien_nama: 'Nama Pasien', nama_pasien: 'Nama Pasien', pasien: { nama: 'Nama Pasien' },
        no_rm: '00-11-22', nik: '3200000000000000' }] },
    })
    const kasus = l.kritis.belum_lapor_daftar![0] as unknown as Record<string, unknown>
    expect(kasus.no_rm).toBe('00-11-22')
    expect(kasus.nama).toBe('Kalium')
    expect(kasus.pasien_nama).toBeUndefined()
    expect(kasus.nama_pasien).toBeUndefined()
    expect(kasus.pasien).toBeUndefined()
    expect(kasus.nik).toBeUndefined()
    expect(JSON.stringify(l)).not.toContain('Nama Pasien')
    expect(JSON.stringify(l)).not.toContain('3200000000000000')
  })

  it('rincian kritis tanpa no. RM dan waktu input: null', () => {
    const l = normalisasiLaporan({
      ...mentah(),
      kritis: { belum_lapor: 1, terlambat: 0, batas_menit: 30, belum_lapor_daftar: [
        { hasil_id: 1, order_id: 1, kode: 'K', nama: 'Kalium', nilai: '6,8', menit: 3, terlambat: false }] },
    })
    expect(l.kritis.belum_lapor_daftar![0]).toMatchObject({ no_rm: null, input_at: null, ruang: null, satuan: null })
  })

  it('kolom usulan yang bentuknya tidak dikenal diperlakukan sebagai belum tersedia', () => {
    const l = normalisasiLaporan({
      ...mentah(),
      kritis: { belum_lapor: 1, terlambat: 0, batas_menit: 30, belum_lapor_daftar: 'x', hari_ini: { jumlah: 'banyak' } },
      pasien_belum_selesai_kemarin: '3',
    })
    expect(l.kritis.belum_lapor_daftar).toBeNull()
    expect(l.kritis.hari_ini).toBeNull()
    expect(l.pasien_belum_selesai_kemarin).toBeNull()
  })

  it('baris rincian tanpa angka menit dilewati', () => {
    const l = normalisasiLaporan({
      ...mentah(),
      kritis: { belum_lapor: 2, terlambat: 0, batas_menit: 30, belum_lapor_daftar: [
        { hasil_id: 1, order_id: 1, kode: 'K', nama: 'Kalium', nilai: '6,8', satuan: null, ruang: null, menit: 3, terlambat: false },
        { hasil_id: 2, order_id: 2, kode: 'NA', nama: 'Natrium', nilai: '118' },
      ] },
    })
    expect(l.kritis.belum_lapor_daftar!.map((k) => k.hasil_id)).toEqual([1])
  })
})
