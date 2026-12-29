/**
 * Nomor HP WhatsApp akun (users.no_wa), sama persis dengan backend/lis/core/telepon.py: ubah keduanya bersamaan.
 *
 * Format tersimpan 62xxxxxxxxxx: angka saja, 10–15 digit, tanpa +, spasi, atau strip. Masukan 08xx, +62xx, dan 62xx
 * (boleh berspasi/berstrip) dinormalkan ke 62xx. Kosong = akun tidak bisa dikirimi WhatsApp. Dipakai juga oleh mock.
 */
export type HasilNoWa = { ok: true; nomor: string | null } | { ok: false; pesan: string }

export const CONTOH_NO_WA = '0812xxxxxxxx'
/** 409 dari backend (backend/lis/core/errors.py NO_WA_DIPAKAI): nomor unik antar akun, pemiliknya tidak disebut. */
export const PESAN_NO_WA_DIPAKAI = 'Nomor ini sudah terdaftar di akun lain.'
/** Kode galat backend yang ditampilkan di bawah isian nomor, bukan di bawah form. */
export const KODE_GALAT_NO_WA: readonly string[] = ['NO_WA_TIDAK_VALID', 'NO_WA_DIPAKAI']
const salah = (pesan: string): HasilNoWa => ({ ok: false, pesan: `${pesan} Contoh: ${CONTOH_NO_WA}.` })
const DIAWALI = 'No. HP WhatsApp harus nomor Indonesia: diawali 08, +62, atau 62.'

export function periksaNoWa(nilai: string | null | undefined): HasilNoWa {
  if (nilai === null || nilai === undefined || !nilai.trim()) return { ok: true, nomor: null }
  let s = nilai.replace(/[\s-]+/g, '')
  const plus = s.startsWith('+')
  if (plus) s = s.slice(1)
  if (!/^[0-9]+$/.test(s)) return salah('No. HP WhatsApp hanya boleh berisi angka (boleh diawali +, dipisah spasi atau strip).')
  if (plus && !s.startsWith('62')) return salah(DIAWALI)
  if (s.startsWith('0')) s = `62${s.slice(1)}`
  if (!s.startsWith('62')) return salah(DIAWALI)
  if (s[2] === '0') return salah('No. HP WhatsApp: setelah kode negara 62, nomor tidak diawali 0 (tulis 62812…, bukan 620812…).')
  if (s.length < 10 || s.length > 15) return salah(`No. HP WhatsApp harus 10–15 digit dalam format 62 (sekarang ${s.length} digit).`)
  return { ok: true, nomor: s }
}

/** 628123456789 → 6281•••••789. Jumlah titik tetap, jadi panjang nomor tidak terbaca. */
export function samarkanNoWa(nomor: string | null | undefined): string | null {
  return nomor ? `${nomor.slice(0, 4)}•••••${nomor.slice(-3)}` : null
}
