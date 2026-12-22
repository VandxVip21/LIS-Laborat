import type { CriticalAction, CriticalCase, CriticalStatus, ReportMethod } from '@/api/types'

/**
 * Logika murni alarm nilai kritis: tanpa Vue, tanpa jaringan, supaya mudah diuji.
 *
 * Siapa memutuskan apa:
 * - Backend memutuskan status kasus, termasuk kapan menjadi `escalated` (batas = pengaturan
 *   `batas_lapor_kritis_menit`, sama dengan banner "kritis terlambat lapor"). Frontend tidak menghitung batas.
 * - Layar ini hanya mengingat di memori: eskalasi mana yang sudah ditanggapi di layar ini (`dikenali`)
 *   dan kasus mana yang sedang dilaporkan oleh petugas di layar ini (`sedangSaya`).
 */

export type JenisAlarm = 'eskalasi' | 'baru' | 'lapor'

export interface ButirAlarm {
  kasus: CriticalCase
  jenis: JenisAlarm
  /** Suara alarm berbunyi selama ada butir yang berbunyi. Formulir yang sedang diisi tidak berbunyi. */
  berbunyi: boolean
}

/** Kunci eskalasi: berganti bila backend memberi batas waktu baru, sehingga eskalasi berikutnya berbunyi lagi. */
export const kunciAlarm = (c: CriticalCase) => `esk:${c.id}:${c.escalation_due_at ?? ''}`

const waktu = (iso: string) => Date.parse(iso)

export function antreanAlarm(kasus: CriticalCase[], dikenali: ReadonlySet<string>, sedangSaya: ReadonlySet<number>): ButirAlarm[] {
  const eskalasi = kasus.filter((c) => c.status === 'escalated' && !dikenali.has(kunciAlarm(c)))
  const baru = kasus.filter((c) => c.status === 'new')
  // Kasus yang saya tangani tetap terbuka sampai laporannya disimpan; kasus yang ditangani layar lain tidak.
  const lapor = kasus.filter((c) => c.status === 'handled' && sedangSaya.has(c.id))
  const lamaDulu = (a: CriticalCase, b: CriticalCase) => waktu(a.resulted_at) - waktu(b.resulted_at)
  return [
    ...eskalasi.sort(lamaDulu).map((c) => ({ kasus: c, jenis: 'eskalasi' as const, berbunyi: true })),
    ...baru.sort(lamaDulu).map((c) => ({ kasus: c, jenis: 'baru' as const, berbunyi: true })),
    ...lapor.sort(lamaDulu).map((c) => ({ kasus: c, jenis: 'lapor' as const, berbunyi: false })),
  ]
}

const PERINGKAT: Record<CriticalStatus, number> = { escalated: 0, new: 1, handled: 2, awaiting_doctor: 3, done: 4 }

/** Daftar "Nilai kritis hari ini": eskalasi paling atas, lalu yang masih terbuka, selesai paling bawah. */
export function urutkanDaftar(kasus: CriticalCase[]): CriticalCase[] {
  return [...kasus].sort((a, b) => PERINGKAT[a.status] - PERINGKAT[b.status] || waktu(b.resulted_at) - waktu(a.resulted_at))
}

export interface IsianLaporan {
  actions: CriticalAction[]
  receiver_name: string
  receiver_role: string
  /** Epoch ms dari pemilih waktu; null bila dikosongkan. */
  reported_at: number | null
  method: ReportMethod
  read_back: boolean
  note: string
}

export type GalatLaporan = Partial<Record<'actions' | 'receiver_name' | 'reported_at' | 'read_back', string>>

/** Toleransi jam PC lab yang sedikit lebih cepat dari server. */
const TOLERANSI_MS = 60_000

export function periksaLaporan(isi: IsianLaporan, hasilKeluar: string, kini = Date.now()): GalatLaporan {
  const g: GalatLaporan = {}
  if (!isi.actions.length) g.actions = 'Pilih minimal satu tindakan.'
  if (!isi.receiver_name.trim()) g.receiver_name = 'Isi nama orang yang menerima laporan.'
  if (isi.reported_at === null) g.reported_at = 'Isi waktu lapor.'
  else if (isi.reported_at > kini + TOLERANSI_MS) g.reported_at = 'Waktu lapor tidak boleh di waktu yang akan datang.'
  else if (isi.reported_at < waktu(hasilKeluar)) g.reported_at = 'Waktu lapor tidak boleh sebelum hasil keluar.'
  if (!isi.read_back) g.read_back = 'Minta penerima mengulang nilainya, cocokkan, lalu centang.'
  return g
}

/** "< 1 menit", "7 menit", "2 j 5 m"; "-" bila salah satu waktu belum ada. */
export function durasi(dari: string | null, sampai: string | number | null): string {
  if (!dari || sampai === null) return '-'
  const akhir = typeof sampai === 'number' ? sampai : waktu(sampai)
  const detik = Math.max(0, Math.floor((akhir - waktu(dari)) / 1000))
  if (detik < 60) return '< 1 menit'
  const m = Math.floor(detik / 60)
  return m < 60 ? `${m} menit` : `${Math.floor(m / 60)} j ${m % 60} m`
}

/** Timer berjalan untuk modal: "04:37" atau "1:02:15". */
export function jamBerjalan(dari: string, kini: number): string {
  const s = Math.max(0, Math.floor((kini - waktu(dari)) / 1000))
  const dua = (x: number) => String(x).padStart(2, '0')
  const j = Math.floor(s / 3600)
  return j ? `${j}:${dua(Math.floor((s % 3600) / 60))}:${dua(s % 60)}` : `${dua(Math.floor(s / 60))}:${dua(s % 60)}`
}

export function batasKritis(c: Pick<CriticalCase, 'critical_low' | 'critical_high' | 'unit'>): string {
  const bawah = c.critical_low !== null ? `< ${c.critical_low}` : ''
  const atas = c.critical_high !== null ? `> ${c.critical_high}` : ''
  return `${[bawah, atas].filter(Boolean).join(' atau ')} ${c.unit}`.trim()
}

export const NAMA_TINDAKAN: Record<CriticalAction, string> = {
  report_dpjp: 'Lapor DPJP', call_ward: 'Hubungi ruang perawatan', rerun: 'Rerun sampel',
}
export const NAMA_CARA: Record<ReportMethod, string> = { phone: 'Telepon', in_person: 'Langsung', whatsapp: 'WhatsApp' }
export const NAMA_STATUS: Record<CriticalStatus, string> = {
  new: 'Baru', handled: 'Ditangani', awaiting_doctor: 'Menunggu validasi dokter', done: 'Selesai', escalated: 'Eskalasi',
}
