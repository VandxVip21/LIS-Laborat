import { GalatApi } from '@/api/client'
import type { Decision, LinkStatus, ValidationRequestDetail } from '@/api/types'
import { jam } from '@/lib/format'

/** Layar akhir halaman dokter. Setelah salah satu ini tampil, tidak ada data pasien di memori halaman. */
export type Akhir =
  | { jenis: 'expired' }
  | { jenis: 'used' }
  | { jenis: 'revoked' }
  | { jenis: 'unknown' }
  | { jenis: 'conflict'; oleh: string; pada: string | null }
  | { jenis: 'jaringan'; pesan: string }
  | { jenis: 'sesi_habis' }
  | { jenis: 'idle' }

export function akhirDariTautan(s: LinkStatus): Akhir | null {
  return s === 'active' ? null : { jenis: s }
}

/**
 * Galat API → layar akhir, atau null bila galat cukup ditampilkan di tempat.
 * - tautan: memuat tautan atau meminta OTP; detail: memuat hasil atau memperbarui status.
 */
export function akhirDariGalat(e: unknown, konteks: 'tautan' | 'detail'): Akhir | null {
  if (!(e instanceof GalatApi)) return null
  if (e.status === 0) return { jenis: 'jaringan', pesan: e.message }
  if (e.status === 401 && konteks === 'detail') return { jenis: 'sesi_habis' }
  if (e.status === 404) return { jenis: 'unknown' }
  if (e.status === 410) return { jenis: 'expired' }
  return null
}

/** Sudah diputuskan orang lain (bukan dokter pemilik sesi ini) → layar "sudah divalidasi dokter lain". */
export function akhirDariKeputusan(d: Decision): Akhir | null {
  if (d.status === 'pending' || d.is_self) return null
  return { jenis: 'conflict', oleh: d.by ?? 'dokter lain', pada: d.at }
}

export type NadaStatus = 'menunggu' | 'baik' | 'ulang' | 'info' | 'peringatan'
export interface StatusBalasan { nada: NadaStatus; judul: string; rincian: string | null }

const LANJUT = 'Menunggu keputusan Anda: balas SETUJU atau ULANG.'

/** Status terkini permintaan dari sisi dokter, untuk blok di atas hasil. */
export function statusBalasan(d: Pick<ValidationRequestDetail, 'decision' | 'doctor_reply'>): StatusBalasan {
  const { decision: k, doctor_reply: b } = d
  if (k.status === 'approved') {
    const catatan = b?.command === 'approve' ? b.note : null
    return { nada: 'baik', judul: `Disetujui pukul ${jam(k.at)}`, rincian: catatan ? `Catatan: ${catatan}` : null }
  }
  if (k.status === 'rerun_requested') {
    const alasan = b?.command === 'rerun' ? b.note : null
    return { nada: 'ulang', judul: `Diminta ulang pukul ${jam(k.at)}`, rincian: alasan ? `Alasan: ${alasan}` : null }
  }
  if (b?.command === 'unrecognized') {
    return { nada: 'peringatan', judul: 'Balasan tidak dikenali, silakan kirim ulang sesuai format',
      rincian: `Balasan Anda pukul ${jam(b.received_at)}: “${b.text}”` }
  }
  if (b?.command === 'ack') {
    return { nada: 'info', judul: `Konfirmasi diterima pukul ${jam(b.received_at)}`, rincian: LANJUT }
  }
  if (b?.command === 'note') {
    return { nada: 'info', judul: `Catatan tercatat pukul ${jam(b.received_at)}`,
      rincian: `${b.note ? `“${b.note}”. ` : ''}${LANJUT}` }
  }
  return { nada: 'menunggu', judul: 'Menunggu balasan Anda',
    rincian: 'Balas pesan WhatsApp dengan kode di bawah. Status di sini diperbarui otomatis.' }
}

/** Kode OTP dari ketikan atau tempelan: hanya angka, maksimal 6. */
export const bersihkanKode = (s: string) => s.replace(/\D/g, '').slice(0, 6)

/** "1:00", "0:05". */
export function hitungMundur(detik: number): string {
  const d = Math.max(0, Math.floor(detik))
  return `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}`
}
