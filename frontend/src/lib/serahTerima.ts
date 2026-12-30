import type { OrderRingkas, Peran } from '@/api/tipe'

/**
 * Pasien yang belum selesai, dikelompokkan per tahap, untuk serah terima shift.
 * Status order mengikuti backend: ORDER (belum ada tabung diambil) -> SAMPLING (sebagian/semua diambil, belum semua
 * diterima lab) -> DITERIMA (semua diterima, hasil belum diisi) -> PROSES (hasil sedang diisi/diverifikasi)
 * -> VERIFIKASI (semua terverifikasi, menunggu validasi dokter) -> SELESAI.
 */
export type KunciTahap = 'lunas' | 'sampling' | 'penerimaan' | 'isi' | 'proses' | 'validasi' | 'lain'

export interface Tahap { kunci: KunciTahap; label: string; keterangan: string }

export interface GrupTahap extends Tahap {
  /** Tahap ini pekerjaan peran yang sedang login: ditampilkan paling atas dan ditandai. */
  milikSaya: boolean
  order: OrderRingkas[]
}

const TAHAP: (Tahap & { status: string[] })[] = [
  { kunci: 'sampling', status: ['ORDER'], label: 'Menunggu sampling', keterangan: 'Belum ada tabung yang diambil.' },
  { kunci: 'penerimaan', status: ['SAMPLING'], label: 'Sampel diambil, belum diterima lab',
    keterangan: 'Tabung sudah diambil, tetapi belum semuanya di-scan masuk lab.' },
  { kunci: 'isi', status: ['DITERIMA'], label: 'Menunggu isi hasil', keterangan: 'Sampel sudah di lab, hasil belum diisi.' },
  { kunci: 'proses', status: ['PROSES'], label: 'Sedang diproses',
    keterangan: 'Sebagian hasil sudah masuk; ada yang belum diisi atau belum diverifikasi.' },
  { kunci: 'validasi', status: ['VERIFIKASI'], label: 'Menunggu validasi dokter',
    keterangan: 'Semua hasil sudah diverifikasi analis.' },
]
const LUNAS: Tahap = { kunci: 'lunas', label: 'Belum lunas', keterangan: 'Order kemarin dan hari ini yang belum dibayar.' }
const LAIN: Tahap = { kunci: 'lain', label: 'Status lain', keterangan: 'Order belum selesai dengan status di luar alur biasa.' }
const SELESAI = ['SELESAI', 'BATAL']

/** Tahap yang menjadi pekerjaan tiap peran. Koordinator ikut analis. Admin melihat semua tanpa penanda. */
const MILIK: Partial<Record<Peran, KunciTahap[]>> = {
  SAMPLING: ['sampling'],
  ANALIS: ['penerimaan', 'isi', 'proses'],
  KOORDINATOR: ['penerimaan', 'isi', 'proses'],
  DOKTER_PK: ['validasi'],
  KASIR: ['lunas'],
}

/** [kemarin, hari ini] sebagai YYYY-MM-DD menurut jam WIB, supaya shift malam yang lewat tengah malam tetap terbawa. */
export function tanggalSerahTerima(sekarang: Date): [string, string] {
  const iso = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d)
  return [iso(new Date(sekarang.getTime() - 86_400_000)), iso(sekarang)]
}

const tanggalWib = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(iso))

/**
 * Jumlah pasien dengan order bertanggal `kemarin` (YYYY-MM-DD, WIB) yang belum selesai dan tidak batal.
 * Pasien dikenali dari No. RM (tanpa spasi di tepi). Order tanpa No. RM tidak bisa dipastikan pasiennya,
 * jadi dihitung satu per satu menurut id order.
 */
export function belumSelesaiKemarin(data: OrderRingkas[], kemarin: string): number {
  const pasien = data
    .filter((o) => !SELESAI.includes(o.status) && tanggalWib(o.tgl_order) === kemarin)
    .map((o) => (o.no_rm ?? '').trim() ? `rm:${o.no_rm.trim()}` : `order:${o.id}`)
  return new Set(pasien).size
}

/** "25 menit" atau "2 j 5 m" sejak order dibuat. */
export function lamaMenunggu(tglOrder: string, sekarang: Date): string {
  const m = Math.max(0, Math.floor((sekarang.getTime() - new Date(tglOrder).getTime()) / 60_000))
  return m < 60 ? `${m} menit` : `${Math.floor(m / 60)} j ${m % 60} m`
}

function urutkan(a: OrderRingkas, b: OrderRingkas): number {
  const cito = Number(b.prioritas === 'CITO') - Number(a.prioritas === 'CITO')
  return cito || a.tgl_order.localeCompare(b.tgl_order) || a.id - b.id
}

export function kelompokkan(data: OrderRingkas[], peran: Peran): GrupTahap[] {
  const unik = [...new Map(data.map((o) => [o.id, o])).values()]
  const milik = MILIK[peran] ?? []
  const belum = unik.filter((o) => !SELESAI.includes(o.status))
  const dikenal = new Set(TAHAP.flatMap((t) => t.status))

  const grup: GrupTahap[] = TAHAP.map(({ status, ...t }) => ({
    ...t, milikSaya: milik.includes(t.kunci), order: belum.filter((o) => status.includes(o.status)),
  }))
  grup.push({ ...LAIN, milikSaya: false, order: belum.filter((o) => !dikenal.has(o.status)) })
  if (milik.includes('lunas')) {
    grup.unshift({ ...LUNAS, milikSaya: true, order: unik.filter((o) => !o.lunas && o.status !== 'BATAL') })
  }
  for (const g of grup) g.order.sort(urutkan)
  return grup.filter((g) => g.order.length > 0)
    .sort((a, b) => Number(b.milikSaya) - Number(a.milikSaya))
}
