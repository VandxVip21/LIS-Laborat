import type { Peran } from '@/api/tipe'

/** Peran yang mewarisi seluruh akses peran lain: koordinator lab boleh semua yang boleh analis (sama dengan backend). */
export const WARISAN: Partial<Record<Peran, Peran[]>> = { ANALIS: ['KOORDINATOR'] }

export function peranBoleh(peran: Peran | null | undefined, daftar: readonly Peran[]): boolean {
  if (!peran) return false
  return daftar.includes(peran) || daftar.some((k) => WARISAN[k]?.includes(peran))
}

export const NAMA_PERAN: Record<Peran, string> = {
  ADMIN: 'Administrator', SAMPLING: 'Petugas sampling', ANALIS: 'Analis', DOKTER_PK: 'Dokter Sp.PK', KASIR: 'Kasir',
  KOORDINATOR: 'Koordinator lab', LOGISTIK: 'Admin logistik',
}
