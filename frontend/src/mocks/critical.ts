import { delay, http, HttpResponse } from 'msw'
import type { CriticalCase, CriticalReportBody } from '@/api/types'
import { getScenario, JEDA_MS, type Scenario } from './scenarios'

/**
 * Mock nilai kritis di lab. Data sepenuhnya fiktif ("Pasien Contoh NN") dan disimpan di memori tab;
 * disusun ulang setiap skenario berganti.
 * Batas eskalasi meniru pengaturan `batas_lapor_kritis_menit` (bawaan 30 menit, sama dengan banner
 * "kritis terlambat lapor"). Di backend nilainya dibaca dari pengaturan; frontend hanya membaca
 * `escalation_due_at` dan tidak pernah menghitung batas sendiri. Untuk melihat eskalasi, pakai ?scenario=escalated.
 */
const MENIT = 60_000
export const BATAS_LAPOR_KRITIS_MENIT = 30
const lalu = (m: number) => new Date(Date.now() - m * MENIT).toISOString()
const nanti = (m: number) => new Date(Date.now() + m * MENIT).toISOString()

interface Contoh { parameter: string; value: string; unit: string; critical_low: number | null; critical_high: number | null }
const CONTOH: Contoh[] = [
  { parameter: 'Kalium', value: '6.9', unit: 'mmol/L', critical_low: 2.8, critical_high: 6.2 },
  { parameter: 'Glukosa sewaktu', value: '38', unit: 'mg/dL', critical_low: 40, critical_high: 450 },
  { parameter: 'Hemoglobin', value: '5.4', unit: 'g/dL', critical_low: 6, critical_high: 20 },
  { parameter: 'Trombosit', value: '14', unit: '10³/µL', critical_low: 20, critical_high: 1000 },
  { parameter: 'Natrium', value: '118', unit: 'mmol/L', critical_low: 120, critical_high: 160 },
]
const RUANG = ['IGD', 'ICU', 'Rawat Inap Melati', 'HCU', 'Rawat Inap Anggrek']

let nomor = 0
function kasus(status: CriticalCase['status'], menitHasil: number, ubah: Partial<CriticalCase> = {}): CriticalCase {
  nomor += 1
  const c = CONTOH[(nomor - 1) % CONTOH.length]!
  const dua = String(nomor).padStart(2, '0')
  return {
    id: 9000 + nomor, status, patient: { name: `Pasien Contoh ${dua}`, mrn: `CONTOH-${String(nomor).padStart(4, '0')}`,
      ward: RUANG[(nomor - 1) % RUANG.length]! },
    ...c, resulted_at: lalu(menitHasil), handled_at: null, reported_at: null, doctor_validated_at: null, escalation_due_at: null,
    ...ubah,
  }
}

/** Kasus yang sudah selesai: memberi isi pada daftar "Nilai kritis hari ini" di semua skenario. */
function riwayatHariIni(): CriticalCase[] {
  return [
    kasus('done', 190, { handled_at: lalu(188), reported_at: lalu(181), doctor_validated_at: lalu(160), wa_status: 'approved' }),
    kasus('awaiting_doctor', 25, { handled_at: lalu(24), reported_at: lalu(20), escalation_due_at: nanti(BATAS_LAPOR_KRITIS_MENIT - 20),
      wa_status: 'read' }),
  ]
}

function susun(s: Scenario): CriticalCase[] {
  nomor = 0
  const dasar = riwayatHariIni()
  switch (s) {
    case 'critical': return [...dasar, kasus('new', 1)]
    case 'multi_critical': return [...dasar, kasus('new', 3), kasus('new', 2), kasus('new', 0)]
    case 'escalated':
      return [...dasar, kasus('escalated', 40, { handled_at: lalu(39), reported_at: lalu(35), escalation_due_at: lalu(5), wa_status: 'sent' })]
    case 'wa_failed':
      return [...dasar, kasus('awaiting_doctor', 12, { handled_at: lalu(11), reported_at: lalu(9),
        escalation_due_at: nanti(BATAS_LAPOR_KRITIS_MENIT - 9), wa_status: 'failed' })]
    // Balasan dokter lewat WhatsApp: status WA kasus menunggu dokter mengikuti balasannya (badge hanya baca).
    case 'replied_ack':
    case 'reply_unrecognized':
      return [...dasar, kasus('awaiting_doctor', 14, { handled_at: lalu(13), reported_at: lalu(10),
        escalation_due_at: s === 'replied_ack' ? null : nanti(BATAS_LAPOR_KRITIS_MENIT - 10),
        wa_status: s === 'replied_ack' ? 'acknowledged' : 'reply_unrecognized' })]
    default: return dasar
  }
}

let db: { skenario: Scenario; kasus: CriticalCase[] } | null = null

function data() {
  const s = getScenario()
  if (!db || db.skenario !== s) db = { skenario: s, kasus: susun(s) }
  // Backend yang memutuskan eskalasi; mock menirunya: menunggu dokter melewati batas → escalated.
  const kini = Date.now()
  for (const k of db.kasus) {
    if (k.status === 'awaiting_doctor' && k.escalation_due_at && Date.parse(k.escalation_due_at) <= kini) k.status = 'escalated'
  }
  return db.kasus
}

/** Untuk test: buang data agar disusun ulang dari skenario. */
export function resetCriticalDb() { db = null }

/** Mode demo ("Simulasikan nilai kritis baru"): tambahkan satu kasus baru ke data mock. */
export function simulateNewCritical(): CriticalCase {
  const baru = kasus('new', 0)
  data().push(baru)
  return baru
}

const galat = (status: number, detail: string) => HttpResponse.json({ detail }, { status })

async function jaringan() {
  await delay(JEDA_MS)
  return getScenario() === 'network_error' ? HttpResponse.error() : null
}

export const criticalHandlers = [
  http.get('*/api/v1/critical-cases', async () => {
    const e = await jaringan(); if (e) return e
    return HttpResponse.json(data())
  }),

  http.post('*/api/v1/critical-cases/:id/acknowledge', async ({ params }) => {
    const e = await jaringan(); if (e) return e
    const k = data().find((x) => x.id === Number(params.id))
    if (!k) return galat(404, 'Kasus nilai kritis tidak ditemukan.')
    const sekarang = new Date().toISOString()
    // Eskalasi ditangani ulang: status tetap escalated sampai dilaporkan lagi; waktu respons pertama dipertahankan.
    if (k.status === 'new') { k.status = 'handled'; k.handled_at = sekarang }
    return HttpResponse.json({ handled_at: k.handled_at ?? sekarang })
  }),

  http.post('*/api/v1/critical-cases/:id/report', async ({ params, request }) => {
    const e = await jaringan(); if (e) return e
    const k = data().find((x) => x.id === Number(params.id))
    if (!k) return galat(404, 'Kasus nilai kritis tidak ditemukan.')
    if (k.status === 'new') return galat(409, 'Tekan "Tangani" dulu sebelum menyimpan laporan.')
    if (k.status === 'done') return galat(409, 'Kasus ini sudah selesai.')
    const b = (await request.json()) as Partial<CriticalReportBody>
    if (!b.actions?.length) return galat(422, 'Pilih minimal satu tindakan.')
    if (!b.receiver_name?.trim()) return galat(422, 'Nama penerima laporan wajib diisi.')
    if (b.read_back !== true) return galat(422, 'Laporan wajib dibacakan ulang (read-back) oleh penerima.')
    if (!b.reported_at || Number.isNaN(Date.parse(b.reported_at))) return galat(422, 'Waktu lapor tidak valid.')
    k.reported_at = b.reported_at
    k.status = 'awaiting_doctor'
    k.wa_status = 'queued' // permintaan validasi WA dibuat backend begitu laporan tersimpan
    // Batas dihitung dari waktu lapor (meniru backend), bukan dari jam PC lab.
    k.escalation_due_at = new Date(Date.parse(b.reported_at) + BATAS_LAPOR_KRITIS_MENIT * MENIT).toISOString()
    return HttpResponse.json(k)
  }),
]
