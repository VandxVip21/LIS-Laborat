import { jumlah, rupiah, tanggal, tanggalJam } from '@/lib/format'

/** Format satu sel laporan inventory menurut nama kolomnya (lis/services/inventory/pantau.py). */
export function sel(key: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '–'
  if (key.startsWith('nilai')) return rupiah(v as number)
  if (key === 'waktu') return tanggalJam(String(v))
  if (key === 'ed') return tanggal(String(v))
  if (key === 'rasio') return `${Number(v).toLocaleString('id-ID', { maximumFractionDigits: 2 })}×`
  if (typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && !['kode', 'lot', 'periode', 'bulan'].includes(key))) return jumlah(v as number)
  return String(v)
}
export const kolomAngka = (key: string) => key.startsWith('nilai') || ['qty', 'saldo', 'masuk', 'keluar', 'batch', 'sisa_hari', 'pasien',
  'qc', 'rerun', 'kalibrasi', 'lain', 'total', 'tes_pasien', 'total_keluar', 'untuk_pasien', 'rasio', 'baris', 'berselisih'].includes(key)
