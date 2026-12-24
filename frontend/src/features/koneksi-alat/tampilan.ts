import type { Instrument, InstrumentStatus } from '@/api/instruments'
import { tanggalJam } from '@/lib/format'

/** Teks tampilan untuk daftar alat. Nada memakai token tema yang sudah lolos uji kontras. */
export const STATUS_TAMPIL: Record<InstrumentStatus, { teks: string; nada: 'baik' | 'netral' | 'buruk' | 'mati' }> = {
  online: { teks: 'Terhubung', nada: 'baik' },
  waiting: { teks: 'Menunggu alat', nada: 'netral' },
  offline: { teks: 'Terputus', nada: 'buruk' },
  inactive: { teks: 'Nonaktif', nada: 'mati' },
}

export function namaKoneksi(i: Pick<Instrument, 'connection'>): string {
  switch (i.connection.type) {
    case 'tcp_server': return 'TCP/IP, LIS server'
    case 'tcp_client': return 'TCP/IP, LIS client'
    case 'serial': return 'Serial RS-232'
    default: return 'Folder'
  }
}

/** Alamat untuk kolom Koneksi (ditampilkan monospace). */
export function alamatKoneksi(i: Pick<Instrument, 'connection'>): string {
  const c = i.connection
  switch (c.type) {
    case 'tcp_client': return `${c.host ?? '?'}:${c.port ?? '?'}`
    case 'tcp_server': return `port ${c.port ?? '?'}`
    case 'serial': return `${c.serial_port ?? '?'} ${c.baud ?? ''} ${c.framing ?? ''}`.trim()
    default: return c.host ?? ''
  }
}

export function namaProtokol(i: Pick<Instrument, 'protocol' | 'protocol_raw'>): string {
  return i.protocol === 'astm' ? 'ASTM' : i.protocol === 'hl7' ? 'HL7' : i.protocol_raw
}

export const namaArah = (d: Instrument['direction']) => (d === 'bi' ? 'Dua arah' : 'Satu arah')

/** "baru saja", "4 menit lalu", "3 jam lalu", lalu tanggal dan jam. */
export function sejak(iso: string | null, kini = Date.now()): string {
  if (!iso) return 'Belum ada'
  const menit = Math.floor((kini - new Date(iso).getTime()) / 60_000)
  if (menit < 1) return 'Baru saja'
  if (menit < 60) return `${menit} menit lalu`
  if (menit < 24 * 60) return `${Math.floor(menit / 60)} jam lalu`
  return tanggalJam(iso)
}

/** Ringkasan di atas tabel: "6 alat: 2 terhubung, 1 menunggu alat, 2 terputus, 1 nonaktif". Nol dilewati. */
export function ringkasan(daftar: Pick<Instrument, 'status'>[]): string {
  const n = (s: InstrumentStatus) => daftar.filter((a) => a.status === s).length
  const bagian = [
    `${n('online')} terhubung`,
    n('waiting') ? `${n('waiting')} menunggu alat` : '',
    n('offline') ? `${n('offline')} terputus` : '',
    n('inactive') ? `${n('inactive')} nonaktif` : '',
  ].filter(Boolean)
  return `${daftar.length} alat: ${bagian.join(', ')}`
}
