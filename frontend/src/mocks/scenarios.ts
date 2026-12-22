/**
 * Skenario mock dipilih lewat query `?scenario=` di URL halaman mana pun, lalu diingat di sessionStorage
 * tab itu supaya tetap berlaku saat berpindah halaman. Tanpa query dan tanpa ingatan: `normal`.
 * Hanya dipakai saat mock aktif (`npm run dev:mock`) dan di test.
 */
export const SCENARIOS = [
  'normal', 'critical', 'multi_critical', 'escalated', 'wa_failed', 'expired', 'used', 'revoked', 'conflict', 'with_otp',
  'otp_wrong', 'network_error', 'waiting_reply', 'replied_approve', 'replied_approve_note', 'replied_rerun', 'replied_ack',
  'reply_unrecognized', 'reply_wrong_number',
] as const
export type Scenario = (typeof SCENARIOS)[number]

export const SCENARIO_INFO: Record<Scenario, string> = {
  normal: 'Tidak ada kasus kritis baru; permintaan validasi berjalan biasa. Halaman dokter tanpa OTP (mode uji coba).',
  critical: 'Satu nilai kritis baru: alarm berbunyi. Tautan dokter berprioritas kritis.',
  multi_critical: 'Tiga nilai kritis baru sekaligus: tampil sebagai antrean.',
  escalated: 'Satu kasus sudah lewat batas waktu tanpa respons dokter: eskalasi ke dokter cadangan.',
  wa_failed: 'Pengiriman WhatsApp gagal untuk satu permintaan: arahan telepon dan kirim ulang.',
  expired: 'Tautan dokter sudah kedaluwarsa.',
  used: 'Tautan dokter sudah dipakai.',
  revoked: 'Tautan dokter dibatalkan laboratorium.',
  conflict: 'Hasil sudah diputuskan dokter lain (decision.is_self = false): halaman dokter menampilkan siapa dan kapan.',
  with_otp: 'Tautan dokter kritis dengan otp_required = true: dokter memasukkan OTP dulu. OTP benar: 123456.',
  otp_wrong: 'OTP diwajibkan dan semua kode ditolak; sisa percobaan berkurang sampai habis.',
  network_error: 'Semua endpoint fitur ini gagal jaringan.',
  waiting_reply: 'Permintaan kritis A7K2 terkirim dan dibaca; dokter belum membalas WhatsApp.',
  replied_approve: 'Dokter membalas "SETUJU A7K2": hasil disetujui.',
  replied_approve_note: 'Dokter membalas "SETUJU A7K2 <catatan>": disetujui dengan catatan.',
  replied_rerun: 'Dokter membalas "ULANG A7K2 <alasan>": minta pemeriksaan ulang.',
  replied_ack: 'Dokter membalas "TERIMA A7K2": sudah menerima, eskalasi berhenti, keputusan belum ada.',
  reply_unrecognized: 'Balasan dokter tidak sesuai format: lab diminta menghubungi dokter.',
  reply_wrong_number: 'Balasan "SETUJU A7K2" datang dari nomor yang bukan dokter tujuan: diabaikan, status tetap.',
}

const KUNCI = 'lis.mock.scenario'
let aktif: Scenario | null = null

const sah = (s: string | null): s is Scenario => !!s && (SCENARIOS as readonly string[]).includes(s)

/** Skenario yang berlaku sekarang. Dibaca ulang dari URL tiap kali, supaya ?scenario= di tengah sesi langsung berlaku. */
export function getScenario(): Scenario {
  if (typeof window !== 'undefined') {
    const dariUrl = new URLSearchParams(window.location.search).get('scenario')
    if (sah(dariUrl)) {
      if (dariUrl !== aktif) setScenario(dariUrl)
      return dariUrl
    }
  }
  if (aktif) return aktif
  const tersimpan = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(KUNCI) : null
  aktif = sah(tersimpan) ? tersimpan : 'normal'
  return aktif
}

/** Ganti skenario. Data mock menyusun ulang isinya sendiri pada permintaan berikutnya. */
export function setScenario(s: Scenario) {
  aktif = s
  if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(KUNCI, s)
}

/** Untuk test: kembali ke keadaan awal tanpa ingatan. */
export function resetScenario() {
  aktif = null
  if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(KUNCI)
}

/** Jeda kecil agar status "memuat" terlihat di demo; nol di test. */
export const JEDA_MS = import.meta.env.MODE === 'test' ? 0 : 350
