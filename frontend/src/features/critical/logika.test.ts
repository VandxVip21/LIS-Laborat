// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { CriticalCase } from '@/api/types'
import { antreanAlarm, batasKritis, durasi, kunciAlarm, periksaLaporan, urutkanDaftar, type IsianLaporan } from './logika'

let n = 0
function k(status: CriticalCase['status'], menitLalu: number, ubah: Partial<CriticalCase> = {}): CriticalCase {
  n += 1
  return {
    id: n, status, patient: { name: `Pasien Contoh ${n}`, mrn: `CONTOH-${n}`, ward: 'ICU' }, parameter: 'Kalium', value: '6.9',
    unit: 'mmol/L', critical_low: 2.8, critical_high: 6.2, resulted_at: new Date(Date.UTC(2026, 11, 21, 8, 0) - menitLalu * 60_000).toISOString(),
    handled_at: null, reported_at: null, doctor_validated_at: null, escalation_due_at: null, ...ubah,
  }
}

describe('antreanAlarm', () => {
  it('kasus baru dan eskalasi yang belum dikenali berbunyi; yang lain tidak', () => {
    const baru = k('new', 1)
    const esk = k('escalated', 30, { escalation_due_at: '2026-12-21T08:00:00Z' })
    const data = [k('done', 90), k('handled', 10), k('awaiting_doctor', 20), baru, esk]
    const a = antreanAlarm(data, new Set(), new Set())
    expect(a.map((x) => [x.kasus.id, x.jenis, x.berbunyi])).toEqual([[esk.id, 'eskalasi', true], [baru.id, 'baru', true]])
  })
  it('eskalasi yang sudah ditangani di layar ini tidak berbunyi lagi, kecuali batas waktunya berganti', () => {
    const esk = k('escalated', 30, { escalation_due_at: '2026-12-21T08:00:00Z' })
    const dikenali = new Set([kunciAlarm(esk)])
    expect(antreanAlarm([esk], dikenali, new Set())).toEqual([])
    const lagi = { ...esk, escalation_due_at: '2026-12-21T08:30:00Z' }
    expect(antreanAlarm([lagi], dikenali, new Set())).toHaveLength(1)
  })
  it('kasus yang sedang saya laporkan tetap di antrean tanpa bunyi; kasus orang lain yang sudah ditangani tidak', () => {
    const milikSaya = k('handled', 5)
    const orangLain = k('handled', 6)
    const a = antreanAlarm([milikSaya, orangLain], new Set(), new Set([milikSaya.id]))
    expect(a.map((x) => [x.kasus.id, x.jenis, x.berbunyi])).toEqual([[milikSaya.id, 'lapor', false]])
  })
  it('urutan: eskalasi, lalu baru (paling lama dulu), lalu formulir yang sedang diisi', () => {
    const lapor = k('handled', 50)
    const baruLama = k('new', 9)
    const baruBaru = k('new', 1)
    const esk = k('escalated', 40, { escalation_due_at: 'x' })
    const a = antreanAlarm([lapor, baruBaru, esk, baruLama], new Set(), new Set([lapor.id]))
    expect(a.map((x) => x.kasus.id)).toEqual([esk.id, baruLama.id, baruBaru.id, lapor.id])
  })
})

describe('urutkanDaftar', () => {
  it('eskalasi selalu paling atas, lalu kasus terbuka, selesai paling bawah; dalam status yang sama terbaru dulu', () => {
    const selesai = k('done', 200)
    const tunggu = k('awaiting_doctor', 30)
    const baru = k('new', 2)
    const esk = k('escalated', 100)
    const tangani = k('handled', 5)
    const tunggu2 = k('awaiting_doctor', 10)
    expect(urutkanDaftar([selesai, tunggu, baru, esk, tangani, tunggu2]).map((x) => x.id))
      .toEqual([esk.id, baru.id, tangani.id, tunggu2.id, tunggu.id, selesai.id])
  })
})

describe('periksaLaporan', () => {
  const sah: IsianLaporan = {
    actions: ['report_dpjp'], receiver_name: 'dr. Contoh', receiver_role: 'DPJP', reported_at: Date.UTC(2026, 11, 21, 8, 5),
    method: 'phone', read_back: true, note: '',
  }
  const kini = Date.UTC(2026, 11, 21, 8, 10)
  const hasilKeluar = '2026-12-21T08:00:00Z'
  it('isian lengkap lolos', () => expect(periksaLaporan(sah, hasilKeluar, kini)).toEqual({}))
  it('menolak tanpa tindakan, nama penerima, dan read-back', () => {
    expect(Object.keys(periksaLaporan({ ...sah, actions: [], receiver_name: '  ', read_back: false }, hasilKeluar, kini)).sort())
      .toEqual(['actions', 'read_back', 'receiver_name'])
  })
  it('menolak waktu lapor kosong, di masa depan, atau sebelum hasil keluar', () => {
    expect(periksaLaporan({ ...sah, reported_at: null }, hasilKeluar, kini).reported_at).toBeTruthy()
    expect(periksaLaporan({ ...sah, reported_at: kini + 5 * 60_000 }, hasilKeluar, kini).reported_at).toMatch(/akan datang/)
    expect(periksaLaporan({ ...sah, reported_at: Date.UTC(2026, 11, 21, 7, 50) }, hasilKeluar, kini).reported_at).toMatch(/sebelum hasil/)
  })
})

describe('format', () => {
  it('durasi dalam menit dan jam', () => {
    expect(durasi('2026-12-21T08:00:00Z', '2026-12-21T08:00:40Z')).toBe('< 1 menit')
    expect(durasi('2026-12-21T08:00:00Z', '2026-12-21T08:07:00Z')).toBe('7 menit')
    expect(durasi('2026-12-21T08:00:00Z', '2026-12-21T10:05:00Z')).toBe('2 j 5 m')
    expect(durasi(null, '2026-12-21T10:05:00Z')).toBe('-')
  })
  it('batas kritis ditulis bawah dan atas sesuai yang tersedia', () => {
    expect(batasKritis(k('new', 0))).toBe('< 2.8 atau > 6.2 mmol/L')
    expect(batasKritis(k('new', 0, { critical_low: null }))).toBe('> 6.2 mmol/L')
    expect(batasKritis(k('new', 0, { critical_high: null }))).toBe('< 2.8 mmol/L')
  })
})
