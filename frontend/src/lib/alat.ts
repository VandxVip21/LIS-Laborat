/** Tampilan pesan mentah alat: satu record per baris, karakter kontrol ASTM/HL7 diberi nama. */
const KONTROL: Record<string, string> = {
  '\x02': '<STX>', '\x03': '<ETX>', '\x04': '<EOT>', '\x05': '<ENQ>', '\x06': '<ACK>', '\x15': '<NAK>',
  '\x17': '<ETB>', '\x0b': '<VT>', '\x1c': '<FS>',
}

export function tampilkanPayload(teks: string): string {
  return teks
    .split(/\r\n|\r|\n/)
    .filter((b) => b.length)
    .map((b) => b.replace(/[\x02-\x06\x15\x17\x0b\x1c]/g, (c) => KONTROL[c] ?? c))
    .join('\n')
}

export type Nada = 'baik' | 'netral' | 'awas' | 'buruk' | 'mati'

/** Keadaan sambungan satu alat untuk ditampilkan. Denyut layanan yang basi mengalahkan status terakhir. */
export function keadaan(a: { aktif: boolean; layanan_hidup: boolean; status_koneksi: string | null }): { teks: string; nada: Nada } {
  if (!a.aktif) return { teks: 'Nonaktif', nada: 'mati' }
  if (!a.layanan_hidup) return { teks: 'Layanan tidak berjalan', nada: 'awas' }
  switch (a.status_koneksi) {
    case 'TERHUBUNG': return { teks: 'Tersambung', nada: 'baik' }
    case 'MENUNGGU': return { teks: 'Menunggu alat', nada: 'netral' }
    case 'TERPUTUS': return { teks: 'Terputus', nada: 'buruk' }
    case 'GALAT': return { teks: 'Gagal dijalankan', nada: 'buruk' }
    default: return { teks: 'Berhenti', nada: 'mati' }
  }
}
