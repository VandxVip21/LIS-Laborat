const ZONA = 'Asia/Jakarta'
type Masukan = string | null | undefined

function bagian(iso: string, opsi: Intl.DateTimeFormatOptions) {
  const d = new Date(iso)
  return Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hourCycle: 'h23', ...opsi }).formatToParts(d).map((p) => [p.type, p.value]),
  )
}

/** "12-12-2026". Tanggal tanpa jam (YYYY-MM-DD) tidak digeser zona waktu. */
export function tanggal(iso: Masukan): string {
  if (!iso) return '-'
  const polos = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (polos) return `${polos[3]}-${polos[2]}-${polos[1]}`
  const p = bagian(iso, { day: '2-digit', month: '2-digit', year: 'numeric' })
  return `${p.day}-${p.month}-${p.year}`
}

/** "08.13" (WIB). */
export function jam(iso: Masukan): string {
  if (!iso) return '-'
  const p = bagian(iso, { hour: '2-digit', minute: '2-digit' })
  return `${p.hour}.${p.minute}`
}

export function tanggalJam(iso: Masukan): string {
  return iso ? `${tanggal(iso)} ${jam(iso)}` : '-'
}

export function rupiah(n: number | string | null | undefined): string {
  const angka = Math.round(Number(n ?? 0))
  return `Rp${angka.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
}

export const NAMA_STATUS_ORDER: Record<string, string> = {
  ORDER: 'Menunggu sampling', SAMPLING: 'Sampling', DITERIMA: 'Sampel diterima', PROSES: 'Diproses',
  VERIFIKASI: 'Terverifikasi', VALIDASI: 'Divalidasi', SELESAI: 'Selesai', BATAL: 'Batal',
}
export const NAMA_STATUS_HASIL: Record<string, string> = {
  KOSONG: 'Belum diisi', DRAFT: 'Draf', VERIFIKASI: 'Terverifikasi', VALIDASI: 'Divalidasi',
}
export const NAMA_STATUS_SPESIMEN: Record<string, string> = {
  MENUNGGU: 'Belum diambil', DIAMBIL: 'Diambil', DITERIMA: 'Diterima lab', DITOLAK: 'Ditolak',
}

/** Jumlah stok: "1.250", "2,5", "0,125" (pemisah Indonesia, tanpa nol di belakang koma). */
export function jumlah(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === '') return '-'
  return Number(n).toLocaleString('id-ID', { maximumFractionDigits: 3 })
}
