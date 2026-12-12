/** Navigasi Enter di tabel input hasil: lompat ke baris berikutnya yang bisa diketik. */

interface BarisHasil { tipe_hasil: string; status: string }

/** Baris bisa diisi bila bukan hasil hitungan dan belum diverifikasi/divalidasi. */
export function bisaDiisi(b: BarisHasil): boolean {
  return b.tipe_hasil !== 'HITUNG' && (b.status === 'KOSONG' || b.status === 'DRAFT')
}

/** Indeks baris berikutnya setelah `indeks` yang bisa diisi, atau null bila sudah di akhir. */
export function berikutnya(daftar: readonly BarisHasil[], indeks: number): number | null {
  for (let i = indeks + 1; i < daftar.length; i++) if (bisaDiisi(daftar[i])) return i
  return null
}
