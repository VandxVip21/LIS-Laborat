import { delay, http, HttpResponse } from 'msw'
import type {
  DoctorNote, DoctorReply, LinkStatus, OrderValidationNotes, PendingValidation, ReplyCommand, RequestStatus, ResendBody,
  ValidationRequestDetail, WaLog, WaStatus,
} from '@/api/types'
import { getScenario, JEDA_MS, type Scenario } from './scenarios'

/**
 * Mock status WhatsApp (lab) dan halaman validasi dokter. Data fiktif, disimpan di memori tab.
 * Bawaan: tautan dokter tanpa OTP (otp_required = false), hasil dibuka lewat POST .../open.
 * Skenario with_otp dan otp_wrong mewajibkan OTP; kode yang diterima 123456 (kecuali otp_wrong).
 * Nomor HP selalu tersamar.
 *
 * Keputusan dokter TIDAK lewat halaman web: dokter membalas WhatsApp dan backend membaca balasannya. Di mock,
 * balasan itu disimulasikan lewat POST /api/v1/__mock/doctor-reply (tombol demo, hanya di mode mock) dan lewat
 * skenario replied_* / reply_*. Balasan yang disimulasikan disiarkan ke tab lain lewat BroadcastChannel supaya
 * halaman dokter dan layar lab yang dibuka berdampingan (dengan skenario yang sama) ikut berubah.
 */
export const OTP_BENAR = '123456'
/** Nomor WhatsApp LIS fiktif untuk balasan (wa.me). */
export const NOMOR_WA_LIS = '6281100000000'
const MENIT = 60_000
const lalu = (m: number) => new Date(Date.now() - m * MENIT).toISOString()
const nanti = (m: number) => new Date(Date.now() + m * MENIT).toISOString()

const DOKTER = { jaga: 'dr. Contoh Jaga, Sp.PK', cadangan: 'dr. Contoh Cadangan, Sp.PK', lain: 'dr. Contoh Lain, Sp.PK' }
const HP = { [DOKTER.jaga]: '0812-****-7890', [DOKTER.cadangan]: '0813-****-4521' } as Record<string, string>
const HP_TIDAK_DIKENAL = '0857-****-1234'

/** Kode balasan per permintaan (fiktif, tetap supaya screenshot dan dokumen konsisten). */
const KODE: Record<number, string> = {
  7001: 'A7K2', 7002: 'B3M8', 7003: 'C5P1', 7004: 'D2R6', 7005: 'E9T4', 7006: 'F4W7', 7010: 'G6X3', 7011: 'H8Y5',
  7012: 'J1Z9', 7013: 'K3N2',
}
const kodeDari = (id: number) => KODE[id] ?? `Z${id % 1000}`
/** Order fiktif pasangan permintaan: Pasien Contoh NN ↔ order 91NN (sama dengan stub screenshot). */
const orderDari = (p: PendingValidation) => 9100 + Number(p.mrn.slice(-4))
const KATA: Record<Exclude<ReplyCommand, 'unrecognized'>, string> = { approve: 'SETUJU', rerun: 'ULANG', note: 'CATATAN', ack: 'TERIMA' }

interface Keputusan { status: Exclude<RequestStatus, 'pending'>; oleh: string; pada: string; diriSendiri: boolean }
interface Db {
  skenario: Scenario
  permintaan: PendingValidation[]
  log: Map<number, WaLog[]>
  keputusan: Map<number, Keputusan>
  balasan: Map<number, DoctorReply>
  catatan: Map<number, DoctorNote[]>
  aksesSah: Set<string>
  percobaanOtp: number
  logId: number
}

/** Balasan masuk yang disimulasikan. */
export interface BalasanSim {
  command: ReplyCommand
  note?: string
  /** Teks apa adanya; bawaan disusun dari perintah, kode, dan catatan. */
  text?: string
  /** Dikirim dari nomor yang bukan dokter tujuan. */
  from_other?: boolean
}

function permintaan(id: number, n: number, wa: WaStatus, menit: number, ubah: Partial<PendingValidation> = {}): PendingValidation {
  const dua = String(n).padStart(2, '0')
  return {
    id, patient_name: `Pasien Contoh ${dua}`, mrn: `CONTOH-${String(n).padStart(4, '0')}`,
    ward: ['IGD', 'ICU', 'Rawat Inap Melati', 'Poli Penyakit Dalam'][n % 4]!, priority: 'normal', wa_status: wa,
    doctor_name: DOKTER.jaga, waiting_minutes: menit, escalation_due_at: null, last_reply_summary: null, ...ubah,
  }
}

const KRITIS: Scenario[] = [
  'critical', 'multi_critical', 'escalated', 'with_otp', 'waiting_reply', 'replied_approve', 'replied_approve_note', 'replied_rerun',
  'replied_ack', 'reply_unrecognized', 'reply_wrong_number',
]

/** Balasan awal permintaan 7001 (milik dokter di halaman /validasi) per skenario. */
const BALASAN_AWAL: Partial<Record<Scenario, BalasanSim>> = {
  replied_approve: { command: 'approve' },
  replied_approve_note: { command: 'approve', note: 'Lanjutkan koreksi kalium, cek ulang 6 jam.' },
  replied_rerun: { command: 'rerun', note: 'Curiga hemolisis, mohon ambil sampel ulang.' },
  replied_ack: { command: 'ack' },
  reply_unrecognized: { command: 'unrecognized', text: 'Oke, nanti saya lihat' },
  reply_wrong_number: { command: 'approve', from_other: true },
}

function susun(s: Scenario): Db {
  const kritis = KRITIS.includes(s)
  const daftar: PendingValidation[] = [
    permintaan(7001, 1, 'read', 12, kritis ? { priority: 'critical', escalation_due_at: nanti(18) } : {}),
    permintaan(7002, 2, 'sent', 6),
    permintaan(7003, 3, 'queued', 1),
    permintaan(7004, 4, 'read', 25),
    permintaan(7005, 5, 'expired', 190),
    permintaan(7006, 6, 'read', 40),
  ]
  if (s === 'wa_failed') {
    daftar.unshift(permintaan(7010, 10, 'failed', 9, { priority: 'critical', escalation_due_at: nanti(6) }))
  }
  if (s === 'escalated') {
    daftar.unshift(permintaan(7011, 11, 'sent', 34, { priority: 'critical', doctor_name: DOKTER.cadangan, escalation_due_at: lalu(4) }))
  }
  if (s === 'multi_critical') {
    daftar.unshift(permintaan(7012, 12, 'queued', 0, { priority: 'critical' }), permintaan(7013, 13, 'sent', 2, { priority: 'critical' }))
  }
  const db: Db = {
    skenario: s, permintaan: daftar, log: new Map(), keputusan: new Map(), balasan: new Map(), catatan: new Map(),
    aksesSah: new Set(), percobaanOtp: 3, logId: 0,
  }
  for (const p of daftar) {
    const awal = tambahLog(db, p.id, DOKTER.jaga, p.wa_status === 'queued' ? 'queued' : p.wa_status === 'failed' ? 'failed' : 'sent',
      null, p.waiting_minutes)
    if (p.wa_status === 'failed') awal.error = 'Gateway tidak merespons (batas waktu 30 detik).'
    if (p.wa_status === 'read') tambahLog(db, p.id, DOKTER.jaga, 'read', null, Math.max(0, p.waiting_minutes - 2))
    if (p.wa_status === 'expired') tambahLog(db, p.id, DOKTER.jaga, 'expired', null, 10)
    if (p.doctor_name === DOKTER.cadangan) tambahLog(db, p.id, DOKTER.cadangan, 'sent', null, 4)
  }
  // Di semua skenario: satu permintaan sudah disetujui dengan catatan, satu diminta ulang, lewat balasan WA.
  terapkanBalasan(db, 7004, { command: 'approve', note: 'Sesuai klinis.' }, 17)
  terapkanBalasan(db, 7006, { command: 'rerun', note: 'Volume sampel kurang, mohon ambil ulang.' }, 32)
  if (s === 'conflict') {
    db.keputusan.set(7001, { status: 'approved', oleh: DOKTER.lain, pada: lalu(3), diriSendiri: false })
    daftar[0]!.wa_status = 'approved'
  }
  const awal = BALASAN_AWAL[s]
  if (awal) terapkanBalasan(db, 7001, awal, 2)
  return db
}

function tambahLog(db: Db, id: number, dokter: string, status: WaStatus, oleh: string | null, menitLalu = 0): WaLog {
  db.logId += 1
  const baris: WaLog = { id: db.logId, at: lalu(menitLalu), direction: 'out', doctor_name: dokter,
    masked_phone: HP[dokter] ?? '08**-****-0000', status, resent_by: oleh, error: null }
  db.log.set(id, [...(db.log.get(id) ?? []), baris])
  return baris
}

const SUDAH_PUTUS: WaStatus[] = ['approved', 'rerun_requested']

/**
 * Tiru pembacaan balasan oleh backend: cocokkan pengirim, kode masih menunggu, lalu terapkan perintah.
 * Balasan yang tidak cocok hanya dicatat di riwayat (matched=false) tanpa mengubah status.
 */
function terapkanBalasan(db: Db, id: number, b: BalasanSim, menitLalu = 0): boolean {
  const p = db.permintaan.find((x) => x.id === id)
  if (!p) return false
  const kode = kodeDari(id)
  const at = lalu(menitLalu)
  const teks = b.text ?? (b.command === 'unrecognized' ? 'ok' : `${KATA[b.command]} ${kode}${b.note ? ` ${b.note}` : ''}`)
  const masuk = (ubah: Partial<WaLog>) => {
    db.logId += 1
    const baris: WaLog = {
      id: db.logId, at, direction: 'in', doctor_name: p.doctor_name, masked_phone: HP[p.doctor_name] ?? '08**-****-0000',
      status: p.wa_status, resent_by: null, error: null, raw_text: teks,
      parsed_command: b.command === 'unrecognized' ? null : b.command, from_masked: HP[p.doctor_name] ?? null,
      matched: true, reason: null, ...ubah,
    }
    db.log.set(id, [...(db.log.get(id) ?? []), baris])
  }

  if (b.from_other) {
    masuk({ from_masked: HP_TIDAK_DIKENAL, matched: false, reason: 'Balasan dari nomor tidak dikenal – diabaikan' })
    return false
  }
  const k = db.keputusan.get(id)
  if (k && (b.command === 'approve' || b.command === 'rerun')) {
    masuk({ matched: false, reason: `${kode} sudah diputuskan oleh ${k.oleh} – diabaikan` })
    return false
  }
  const tanpaAlasan = b.command === 'rerun' && !b.note?.trim()
  const perintah: ReplyCommand = tanpaAlasan ? 'unrecognized' : b.command
  const balasan: DoctorReply = { command: perintah, text: teks, note: b.note?.trim() || null, received_at: at,
    from_masked: HP[p.doctor_name] ?? '08**-****-0000' }
  db.balasan.set(id, balasan)
  p.last_reply_summary = balasan

  const catat = (t: string | null) => {
    if (t) db.catatan.set(id, [...(db.catatan.get(id) ?? []), { text: t, by: p.doctor_name, at, source: 'whatsapp' }])
  }
  const belumPutus = !SUDAH_PUTUS.includes(p.wa_status)
  switch (perintah) {
    case 'approve':
      db.keputusan.set(id, { status: 'approved', oleh: p.doctor_name, pada: at, diriSendiri: true })
      p.wa_status = 'approved'
      catat(balasan.note)
      break
    case 'rerun':
      db.keputusan.set(id, { status: 'rerun_requested', oleh: p.doctor_name, pada: at, diriSendiri: true })
      p.wa_status = 'rerun_requested'
      catat(balasan.note)
      break
    case 'note':
      catat(balasan.note)
      if (belumPutus) p.wa_status = 'acknowledged'
      break
    case 'ack':
      if (belumPutus) p.wa_status = 'acknowledged'
      break
    case 'unrecognized':
      if (belumPutus) p.wa_status = 'reply_unrecognized'
      break
  }
  // TERIMA atau balasan valid pertama menghentikan timer eskalasi.
  if (perintah !== 'unrecognized') p.escalation_due_at = null
  masuk({
    status: p.wa_status, parsed_command: perintah === 'unrecognized' ? null : perintah, matched: perintah !== 'unrecognized',
    reason: perintah === 'unrecognized' ? (tanpaAlasan ? 'ULANG tanpa alasan – minta dokter mengirim ulang' : 'Format tidak dikenali') : null,
  })
  return true
}

let db: Db | null = null
function data(): Db {
  const s = getScenario()
  if (!db || db.skenario !== s) db = susun(s)
  return db
}
export function resetValidationDb() { db = null }

// Sinkron antar-tab (hanya di browser mode mock; test memakai MODE "test" sehingga kanal tidak dibuat).
type Siaran = { skenario: Scenario; id: number; balasan: BalasanSim }
const kanal = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' && import.meta.env.MODE === 'mock'
  ? new BroadcastChannel('lis-mock-balasan-dokter') : null
kanal?.addEventListener('message', (e: MessageEvent<Siaran>) => {
  const d = data()
  if (e.data.skenario === d.skenario) terapkanBalasan(d, e.data.id, e.data.balasan)
})

/** Simulasikan satu balasan WhatsApp dokter (dipakai tombol demo dan test). */
export function simulasikanBalasan(id: number, b: BalasanSim): boolean {
  const d = data()
  const ok = terapkanBalasan(d, id, b)
  kanal?.postMessage({ skenario: d.skenario, id, balasan: b } satisfies Siaran)
  return ok
}

/** Satu permintaan validasi lengkap untuk dokter. Prioritas kritis bila skenarionya kritis. */
function detail(id: number, d: Db): ValidationRequestDetail {
  const kritis = d.skenario !== 'normal'
  const k = d.keputusan.get(id)
  return {
    id, priority: kritis ? 'critical' : 'normal',
    patient: { name: 'Pasien Contoh 01', mrn: 'CONTOH-0001', age: 58, sex: 'L', ward: 'ICU' },
    order: { number: 'LAB-CONTOH-0001', requested_by: 'dr. Contoh Pengirim, Sp.PD', sampled_at: lalu(55) },
    results: [
      { code: 'K', name: 'Kalium', value: kritis ? '6.9' : '4.8', unit: 'mmol/L', ref_text: '3.5 – 5.1', flag: kritis ? 'HH' : 'N',
        is_critical: kritis, history: [{ value: '5.6', date: lalu(60 * 24) }, { value: '5.2', date: lalu(60 * 72) }, { value: '4.9', date: lalu(60 * 24 * 9) }] },
      { code: 'NA', name: 'Natrium', value: '134', unit: 'mmol/L', ref_text: '136 – 145', flag: 'L', is_critical: false,
        history: [{ value: '137', date: lalu(60 * 24) }] },
      { code: 'CL', name: 'Klorida', value: '101', unit: 'mmol/L', ref_text: '98 – 107', flag: 'N', is_critical: false, history: [] },
      { code: 'UR', name: 'Ureum', value: '142', unit: 'mg/dL', ref_text: '15 – 40', flag: 'H', is_critical: false,
        history: [{ value: '120', date: lalu(60 * 24) }, { value: '96', date: lalu(60 * 72) }] },
      { code: 'CR', name: 'Kreatinin', value: '4.1', unit: 'mg/dL', ref_text: '0.7 – 1.3', flag: 'H', is_critical: false,
        history: [{ value: '3.6', date: lalu(60 * 24) }] },
    ],
    analyst_validation: { name: 'Analis Contoh', validated_at: lalu(30), note: kritis ? 'Sampel tidak hemolisis; diulang, hasil sama.' : null },
    critical_actions: kritis
      ? [{ action: 'report_dpjp', receiver: 'dr. Contoh DPJP', at: lalu(26), read_back: true },
        { action: 'call_ward', receiver: 'Ns. Contoh Perawat (ICU)', at: lalu(24), read_back: true }]
      : [],
    decision: k ? { status: k.status, by: k.oleh, at: k.pada, is_self: k.diriSendiri }
      : { status: 'pending', by: null, at: null, is_self: false },
    reply_code: kodeDari(id),
    wa_reply_number: NOMOR_WA_LIS,
    doctor_reply: d.balasan.get(id) ?? null,
    notes: d.catatan.get(id) ?? [],
  }
}

const galat = (status: number, body: Record<string, unknown>) => HttpResponse.json(body, { status })

async function jaringan() {
  await delay(JEDA_MS)
  return getScenario() === 'network_error' ? HttpResponse.error() : null
}

function bearer(request: Request): string | null {
  const h = request.headers.get('Authorization') ?? ''
  return h.startsWith('Bearer ') ? h.slice(7) : null
}

function statusTautan(s: Scenario): LinkStatus {
  return s === 'expired' ? 'expired' : s === 'used' ? 'used' : s === 'revoked' ? 'revoked' : 'active'
}

/** Skenario yang mewajibkan OTP. Selain ini: tahap uji coba tanpa OTP. */
const WAJIB_OTP: Scenario[] = ['with_otp', 'otp_wrong']

/** Akses baru ke permintaan 7001 (satu-satunya permintaan milik dokter di halaman /validasi). */
function beriAkses(d: Db) {
  const access = `mock-${crypto.randomUUID()}`
  d.aksesSah.add(access)
  return HttpResponse.json({ access_token: access, expires_at: nanti(10), request_id: 7001 })
}

export const validationHandlers = [
  // ─── Lab ───
  http.get('*/api/v1/validation-requests', async ({ request }) => {
    const e = await jaringan(); if (e) return e
    const d = data()
    const order = new URL(request.url).searchParams.get('order_id')
    if (order !== null) {
      const isi: OrderValidationNotes[] = d.permintaan.filter((p) => orderDari(p) === Number(order)).map((p) => {
        const k = d.keputusan.get(p.id)
        return { id: p.id, reply_code: kodeDari(p.id), doctor_name: p.doctor_name, wa_status: p.wa_status,
          decision: k ? { status: k.status, by: k.oleh, at: k.pada, is_self: false } : { status: 'pending', by: null, at: null, is_self: false },
          notes: d.catatan.get(p.id) ?? [] }
      })
      return HttpResponse.json(isi)
    }
    return HttpResponse.json(d.permintaan)
  }),

  http.get('*/api/v1/validation-requests/:id/wa-logs', async ({ params }) => {
    const e = await jaringan(); if (e) return e
    const id = Number(params.id)
    if (!data().permintaan.some((p) => p.id === id)) return galat(404, { detail: 'Permintaan validasi tidak ditemukan.' })
    return HttpResponse.json([...(data().log.get(id) ?? [])].reverse())
  }),

  http.post('*/api/v1/validation-requests/:id/resend-wa', async ({ params, request }) => {
    const e = await jaringan(); if (e) return e
    const d = data()
    const p = d.permintaan.find((x) => x.id === Number(params.id))
    if (!p) return galat(404, { detail: 'Permintaan validasi tidak ditemukan.' })
    const { target } = (await request.json()) as Partial<ResendBody>
    if (target !== 'same' && target !== 'backup') return galat(422, { detail: 'Tujuan kirim ulang tidak dikenal.' })
    if (target === 'backup') p.doctor_name = DOKTER.cadangan
    p.wa_status = 'sent'
    p.waiting_minutes = 0
    tambahLog(d, p.id, p.doctor_name, 'sent', 'Analis Contoh')
    return HttpResponse.json(p)
  }),

  // ─── Demo: balasan WhatsApp dokter (tidak ada di backend) ───
  http.post('*/api/v1/__mock/doctor-reply', async ({ request }) => {
    const b = (await request.json()) as BalasanSim & { request_id: number }
    if (!data().permintaan.some((p) => p.id === b.request_id)) return galat(404, { detail: 'Permintaan tidak ditemukan.' })
    simulasikanBalasan(b.request_id, { command: b.command, note: b.note, text: b.text, from_other: b.from_other })
    return HttpResponse.json({ ok: true })
  }),

  // ─── Dokter ───
  http.get('*/api/v1/validation-links/:token', async () => {
    const e = await jaringan(); if (e) return e
    const s = getScenario()
    return HttpResponse.json({
      status: statusTautan(s), priority: s === 'normal' ? 'normal' : 'critical', expires_at: nanti(45),
      otp_required: WAJIB_OTP.includes(s),
    })
  }),

  // Tanpa OTP: hanya bila tautan aktif dan OTP tidak diwajibkan. Backend asli mencatat setiap pembukaan.
  http.post('*/api/v1/validation-links/:token/open', async () => {
    const e = await jaringan(); if (e) return e
    const s = getScenario()
    if (statusTautan(s) !== 'active') return galat(410, { detail: 'Tautan tidak berlaku lagi.' })
    if (WAJIB_OTP.includes(s)) return galat(403, { detail: 'Tautan ini memerlukan kode OTP.' })
    return beriAkses(data())
  }),

  http.post('*/api/v1/validation-links/:token/otp', async () => {
    const e = await jaringan(); if (e) return e
    const s = getScenario()
    if (statusTautan(s) !== 'active') return galat(410, { detail: 'Tautan tidak berlaku lagi.' })
    data().percobaanOtp = 3
    return HttpResponse.json({ masked_phone: HP[DOKTER.jaga], resend_after_seconds: 60 })
  }),

  http.post('*/api/v1/validation-links/:token/otp/verify', async ({ request }) => {
    const e = await jaringan(); if (e) return e
    const d = data()
    const { code } = (await request.json()) as { code?: string }
    if (d.percobaanOtp <= 0) return galat(401, { detail: 'Percobaan habis. Minta kode baru.', attempts_left: 0 })
    if (getScenario() === 'otp_wrong' || code !== OTP_BENAR) {
      d.percobaanOtp -= 1
      return galat(401, { detail: 'Kode OTP salah.', attempts_left: d.percobaanOtp })
    }
    return beriAkses(d)
  }),

  http.get('*/api/v1/validation-requests/:id', async ({ params, request }) => {
    const e = await jaringan(); if (e) return e
    const d = data()
    const t = bearer(request)
    if (!t || !d.aksesSah.has(t)) return galat(401, { detail: 'Sesi validasi berakhir. Buka ulang tautan dari WhatsApp.' })
    return HttpResponse.json(detail(Number(params.id), d))
  }),
]
