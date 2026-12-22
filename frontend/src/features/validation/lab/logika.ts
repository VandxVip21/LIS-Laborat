import type { PendingValidation, WaStatus } from '@/api/types'

/** Label layar untuk status WhatsApp, urut seperti di kontrak. */
export const NAMA_WA: Record<WaStatus, string> = {
  queued: 'Menunggu dikirim', sent: 'Terkirim', read: 'Dibaca', acknowledged: 'Dokter sudah menerima',
  reply_unrecognized: 'Balasan tidak dikenali', failed: 'Gagal', approved: 'Disetujui', rerun_requested: 'Diminta ulang',
  expired: 'Kedaluwarsa',
}

/**
 * Status yang menuntut petugas lab bertindak: telepon dokter (gagal, balasan tidak dikenali), kirim ulang
 * (kedaluwarsa), atau periksa ulang sampel (diminta ulang). Lab tidak pernah menyetujui atas nama dokter.
 */
export function perluTindakan(s: WaStatus): boolean {
  return s === 'failed' || s === 'reply_unrecognized' || s === 'expired' || s === 'rerun_requested'
}

/**
 * Peringkat baris: gagal kirim paling atas karena dokter belum tahu sama sekali; balasan tidak dikenali berikutnya
 * (dokter mengira sudah memutuskan); lalu yang perlu ditindaklanjuti; lalu yang masih menunggu keputusan dokter;
 * yang sudah disetujui paling bawah.
 */
const PERINGKAT: Record<WaStatus, number> = {
  failed: 0, reply_unrecognized: 1, expired: 2, rerun_requested: 3, queued: 4, sent: 4, read: 4, acknowledged: 4, approved: 5,
}

/** Urutan tampil. Dalam kelompok yang sama: prioritas kritis dulu, lalu yang paling lama menunggu. */
export function urutkanPermintaan(daftar: readonly PendingValidation[]): PendingValidation[] {
  return [...daftar].sort((a, b) =>
    PERINGKAT[a.wa_status] - PERINGKAT[b.wa_status]
    || Number(b.priority === 'critical') - Number(a.priority === 'critical')
    || b.waiting_minutes - a.waiting_minutes)
}

/** "< 1 menit", "12 menit", "3 j 10 m". */
export function lamaMenunggu(menit: number): string {
  if (menit < 1) return '< 1 menit'
  return menit < 60 ? `${menit} menit` : `${Math.floor(menit / 60)} j ${menit % 60} m`
}
