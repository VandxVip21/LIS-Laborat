/**
 * Kontrak API fitur "Nilai kritis dan validasi online dokter via WhatsApp".
 * Endpoint ini belum ada di backend; frontend memakai mock MSW (src/mocks) sampai backend siap.
 * Nama field mengikuti kontrak yang disepakati (bahasa Inggris, snake_case) dan TIDAK diterjemahkan,
 * supaya mock dan backend bisa ditukar tanpa mengubah komponen.
 *
 * Bagian yang ditandai "USULAN FRONTEND" tidak disebut di kontrak; bentuknya diusulkan di
 * frontend/docs/api-requests.md dan perlu dikonfirmasi tim backend.
 */

/** Waktu dalam ISO 8601 dengan zona (UTC dari server). */
export type IsoTime = string

// ─── Nilai kritis (lab) ──────────────────────────────────────────────────────

export type CriticalStatus = 'new' | 'handled' | 'awaiting_doctor' | 'done' | 'escalated'

export interface CriticalCase {
  id: number
  status: CriticalStatus
  patient: { name: string; mrn: string; ward: string }
  parameter: string
  value: string
  unit: string
  critical_low: number | null
  critical_high: number | null
  resulted_at: IsoTime
  handled_at: IsoTime | null
  reported_at: IsoTime | null
  doctor_validated_at: IsoTime | null
  escalation_due_at: IsoTime | null
  /**
   * USULAN FRONTEND: status WhatsApp permintaan validasi dokter untuk kasus ini (null bila belum dikirim).
   * Hanya ditampilkan (badge) di daftar nilai kritis; sumbernya permintaan validasi yang sama.
   */
  wa_status?: WaStatus | null
}

export interface AcknowledgeResponse { handled_at: IsoTime }

export type CriticalAction = 'report_dpjp' | 'call_ward' | 'rerun'
export type ReportMethod = 'phone' | 'in_person' | 'whatsapp'

export interface CriticalReportBody {
  actions: CriticalAction[]
  receiver_name: string
  receiver_role: string
  reported_at: IsoTime
  method: ReportMethod
  read_back: true
  note?: string
}

/** USULAN FRONTEND: respons POST /critical-cases/:id/report = kasus yang sudah diperbarui. */
export type CriticalReportResponse = CriticalCase

// ─── Status WhatsApp (lab) ───────────────────────────────────────────────────

export type Priority = 'critical' | 'normal'

/**
 * USULAN FRONTEND: nilai wa_status tidak dirinci di kontrak. Label di layar:
 * queued=Menunggu dikirim, sent=Terkirim, read=Dibaca, acknowledged=Dokter sudah menerima,
 * reply_unrecognized=Balasan tidak dikenali, failed=Gagal, approved=Disetujui, rerun_requested=Diminta ulang,
 * expired=Kedaluwarsa.
 */
export type WaStatus =
  | 'queued' | 'sent' | 'read' | 'acknowledged' | 'reply_unrecognized' | 'failed' | 'approved' | 'rerun_requested' | 'expired'

/**
 * Perintah yang terbaca dari balasan WhatsApp dokter (dibaca backend, bukan frontend):
 * SETUJU=approve, ULANG=rerun, CATATAN=note, TERIMA=ack, selain itu unrecognized.
 */
export type ReplyCommand = 'approve' | 'rerun' | 'note' | 'ack' | 'unrecognized'

/** USULAN FRONTEND: balasan WhatsApp terakhir yang cocok (dari dokter tujuan) untuk satu permintaan. */
export interface DoctorReply {
  command: ReplyCommand
  /** Teks balasan apa adanya. */
  text: string
  /** Catatan (SETUJU/CATATAN) atau alasan (ULANG) setelah kode; null bila tidak ada. */
  note: string | null
  received_at: IsoTime
  /** Nomor pengirim, selalu tersamar dari server. */
  from_masked: string
}

/** USULAN FRONTEND: catatan dokter pada permintaan validasi. */
export interface DoctorNote {
  text: string
  by: string
  at: IsoTime
  source: 'whatsapp' | 'app'
}

export interface PendingValidation {
  id: number
  patient_name: string
  mrn: string
  ward: string
  priority: Priority
  wa_status: WaStatus
  doctor_name: string
  waiting_minutes: number
  escalation_due_at: IsoTime | null
  /** USULAN FRONTEND: balasan terakhir dokter tujuan, untuk kolom "Balasan dokter"; null bila belum membalas. */
  last_reply_summary?: DoctorReply | null
}

/** USULAN FRONTEND: bentuk satu baris riwayat. Kiriman keluar (direction "out") dan balasan masuk ("in"). */
export interface WaLog {
  id: number
  at: IsoTime
  /** Bawaan "out" bila tidak dikirim. */
  direction?: 'out' | 'in'
  doctor_name: string
  /** Selalu tersamar dari server, mis. "0812-****-7890". Frontend tidak pernah menerima nomor utuh. */
  masked_phone: string
  status: WaStatus
  /** Nama petugas yang menekan "Kirim ulang"; null untuk kiriman otomatis sistem. */
  resent_by: string | null
  /** Pesan galat gateway bila status failed. */
  error: string | null
  /** Balasan masuk: teks apa adanya. */
  raw_text?: string | null
  /** Balasan masuk: perintah yang terbaca, null bila tidak terbaca. */
  parsed_command?: ReplyCommand | null
  /** Balasan masuk: nomor pengirim tersamar. */
  from_masked?: string | null
  /** Balasan masuk: true bila diterapkan ke permintaan; false bila diabaikan (lihat reason). */
  matched?: boolean | null
  /** Balasan masuk yang diabaikan: alasannya, mis. "Balasan dari nomor tidak dikenal – diabaikan". */
  reason?: string | null
}

/** USULAN FRONTEND: keputusan dokter atas permintaan. `is_self` = diputuskan dokter pemilik sesi ini. */
export interface Decision {
  status: RequestStatus
  by: string | null
  at: IsoTime | null
  is_self: boolean
}

/** USULAN FRONTEND: isi GET /validation-requests?order_id=:id untuk panel catatan dokter di detail hasil. */
export interface OrderValidationNotes {
  id: number
  reply_code: string
  doctor_name: string
  wa_status: WaStatus
  decision: Decision
  notes: DoctorNote[]
}

export type ResendTarget = 'same' | 'backup'
export interface ResendBody { target: ResendTarget }
/** USULAN FRONTEND: respons kirim ulang = permintaan yang sudah diperbarui. */
export type ResendResponse = PendingValidation

// ─── Halaman dokter (/validasi/:token) ───────────────────────────────────────

export type LinkStatus = 'active' | 'expired' | 'used' | 'revoked'

export interface ValidationLink {
  status: LinkStatus
  priority: Priority
  expires_at: IsoTime
  /**
   * USULAN FRONTEND. true: dokter harus memasukkan OTP sebelum melihat hasil.
   * false atau tidak ada (bawaan, tahap uji coba dengan data dummy): hasil langsung dibuka lewat
   * POST /validation-links/:token/open. Frontend tidak perlu diubah saat OTP diaktifkan lagi.
   */
  otp_required?: boolean
}

export interface OtpSent { masked_phone: string; resend_after_seconds: number }

export interface OtpVerifyBody { code: string }
/** Akses ke satu permintaan: hasil verifikasi OTP, atau hasil membuka tautan saat OTP tidak diwajibkan. */
export interface OtpVerified { access_token: string; expires_at: IsoTime; request_id: number }
/** USULAN FRONTEND: respons POST /validation-links/:token/open, bentuknya sama dengan verifikasi OTP. */
export type LinkOpened = OtpVerified
/** Isi body 401 saat kode OTP salah. */
export interface OtpRejected { attempts_left: number }

export type ResultFlag = 'H' | 'L' | 'HH' | 'LL' | 'N' | 'A' | null

export interface ValidationResult {
  code: string
  name: string
  value: string
  unit: string
  ref_text: string
  flag: ResultFlag
  is_critical: boolean
  /** Paling banyak 3 hasil terakhir parameter yang sama, terbaru dulu. */
  history: { value: string; date: IsoTime }[]
}

/** USULAN FRONTEND: status permintaan validasi dari sisi dokter. */
export type RequestStatus = 'pending' | 'approved' | 'rerun_requested'

/**
 * Dokter TIDAK memutuskan lewat halaman ini: keputusan dikirim sebagai balasan WhatsApp dan dibaca backend.
 * Halaman hanya menampilkan hasil dan status terkini (ditanya ulang tiap 10 detik).
 */
export interface ValidationRequestDetail {
  id: number
  priority: Priority
  patient: { name: string; mrn: string; age: number; sex: 'L' | 'P'; ward: string }
  order: { number: string; requested_by: string; sampled_at: IsoTime }
  results: ValidationResult[]
  analyst_validation: { name: string; validated_at: IsoTime; note: string | null }
  critical_actions: { action: CriticalAction; receiver: string; at: IsoTime; read_back: boolean }[]
  /** USULAN FRONTEND: keputusan terkini. Bukan pending dan is_self=false → layar "sudah divalidasi dokter lain". */
  decision: Decision
  /** USULAN FRONTEND: kode pendek permintaan untuk balasan WA, mis. "A7K2". */
  reply_code: string
  /** USULAN FRONTEND: nomor WhatsApp LIS tujuan balasan, angka dengan kode negara, mis. "62xxxxxxxxxx". */
  wa_reply_number: string
  /** USULAN FRONTEND: balasan terakhir yang cocok dari dokter ini; null bila belum membalas. */
  doctor_reply: DoctorReply | null
  /** USULAN FRONTEND: catatan dokter pada permintaan ini, terlama dulu. */
  notes: DoctorNote[]
}
