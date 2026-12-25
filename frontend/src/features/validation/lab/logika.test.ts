// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { PendingValidation, WaStatus } from '@/api/types'
import { lamaMenunggu, NAMA_WA, perluTindakan, urutkanPermintaan } from './logika'

const p = (id: number, wa: WaStatus, menit: number, kritis = false): PendingValidation => ({
  id, patient_name: `Pasien Contoh ${id}`, mrn: `CONTOH-${id}`, ward: 'ICU', priority: kritis ? 'critical' : 'normal',
  wa_status: wa, doctor_name: 'dr. Contoh', waiting_minutes: menit, escalation_due_at: null,
})

describe('NAMA_WA', () => {
  it('memberi label Indonesia untuk kesembilan status', () => {
    expect(NAMA_WA).toEqual({
      queued: 'Menunggu dikirim', sent: 'Terkirim', read: 'Dibaca', acknowledged: 'Dokter sudah menerima',
      reply_unrecognized: 'Balasan tidak dikenali', failed: 'Gagal', approved: 'Disetujui', rerun_requested: 'Diminta ulang',
      expired: 'Kedaluwarsa',
    })
  })
})

describe('urutkanPermintaan', () => {
  it('menaruh Gagal paling atas, lalu balasan tidak dikenali, lalu yang perlu ditindaklanjuti, lalu yang menunggu, Disetujui paling bawah', () => {
    const urut = urutkanPermintaan([
      p(1, 'approved', 40), p(2, 'sent', 5), p(3, 'failed', 2), p(4, 'expired', 200), p(5, 'rerun_requested', 30), p(6, 'queued', 1),
      p(7, 'reply_unrecognized', 3), p(8, 'acknowledged', 8),
    ]).map((x) => x.id)
    expect(urut).toEqual([3, 7, 4, 5, 8, 2, 6, 1])
  })

  it('dalam kelompok yang sama: prioritas kritis dulu, lalu yang paling lama menunggu', () => {
    const urut = urutkanPermintaan([p(1, 'sent', 30), p(2, 'read', 5, true), p(3, 'sent', 50)]).map((x) => x.id)
    expect(urut).toEqual([2, 3, 1])
  })

  it('tidak mengubah larik asli', () => {
    const asli = [p(1, 'approved', 1), p(2, 'failed', 1)]
    urutkanPermintaan(asli)
    expect(asli.map((x) => x.id)).toEqual([1, 2])
  })
})

describe('perluTindakan', () => {
  it('benar hanya untuk Gagal, Balasan tidak dikenali, Kedaluwarsa, dan Diminta ulang', () => {
    const ya = (['failed', 'reply_unrecognized', 'expired', 'rerun_requested'] as WaStatus[]).map(perluTindakan)
    const tidak = (['queued', 'sent', 'read', 'acknowledged', 'approved'] as WaStatus[]).map(perluTindakan)
    expect(ya).toEqual([true, true, true, true])
    expect(tidak).toEqual([false, false, false, false, false])
  })
})

describe('lamaMenunggu', () => {
  it('menulis menit dalam bahasa sehari-hari', () => {
    expect(lamaMenunggu(0)).toBe('< 1 menit')
    expect(lamaMenunggu(12)).toBe('12 menit')
    expect(lamaMenunggu(60)).toBe('1 j 0 m')
    expect(lamaMenunggu(190)).toBe('3 j 10 m')
  })
})
