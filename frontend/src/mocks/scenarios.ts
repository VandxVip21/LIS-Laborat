/**
 * Skenario mock dipilih lewat query `?scenario=` di URL halaman mana pun, lalu diingat di sessionStorage
 * tab itu supaya tetap berlaku saat berpindah halaman. Tanpa query dan tanpa ingatan: `normal`.
 * Hanya dipakai saat mock aktif (`npm run dev:mock`) dan di test.
 */
export const SCENARIOS = [
  'normal', 'critical', 'multi_critical', 'escalated', 'wa_failed', 'expired', 'used', 'revoked', 'conflict', 'with_otp',
  'otp_wrong', 'network_error', 'waiting_reply', 'replied_approve', 'replied_approve_note', 'replied_rerun', 'replied_ack',
  'reply_unrecognized', 'reply_wrong_number',
  // Koneksi alat (flag VITE_FITUR_KONEKSI_ALAT)
  'alat_ok', 'alat_timeout', 'alat_refused', 'alat_unreachable', 'alat_port_terpakai', 'alat_serial_tidak_ada',
  'alat_serial_ditolak', 'alat_galat_lain', 'alat_lambat', 'alat_siap_menerima', 'alat_layanan_mati',
  // Dashboard baru (flag VITE_FITUR_DASHBOARD_BARU)
  'dashboard_ramai', 'dashboard_ramai_rinci', 'dashboard_aman', 'dashboard_banyak_kritis', 'dashboard_galat_sebagian', 'dashboard_kosong',
  'dashboard_galat', 'dashboard_memuat',
  // Halaman Pengguna: nomor WhatsApp Dokter PK (users.no_wa)
  'pengguna_no_wa',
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
  alat_ok: 'Koneksi alat: tes koneksi berhasil (menyambung, tersambung, menyimpan pengaturan).',
  alat_timeout: 'Koneksi alat: alat tidak merespons dalam batas waktu (kode timeout).',
  alat_refused: 'Koneksi alat: alamat alat menolak sambungan (kode connection_refused).',
  alat_unreachable: 'Koneksi alat: alamat IP tidak terjangkau dari server LIS (kode host_unreachable).',
  alat_port_terpakai: 'Koneksi alat: port di server LIS sudah dipakai program lain (kode port_in_use).',
  alat_serial_tidak_ada: 'Koneksi alat: port serial tidak ditemukan di server (kode serial_port_not_found).',
  alat_serial_ditolak: 'Koneksi alat: layanan tidak punya izin membuka port serial (kode serial_permission_denied).',
  alat_galat_lain: 'Koneksi alat: galat tak terduga di layanan interfacing (kode unknown).',
  alat_lambat: 'Koneksi alat: tes berhasil tetapi tiap langkah butuh ±3 detik, untuk melihat tiap tahap.',
  alat_siap_menerima: 'Koneksi alat mode LIS sebagai server: port terbuka, alat belum menyambung (hasil "Siap menerima").',
  alat_layanan_mati: 'Koneksi alat: layanan interfacing tidak berjalan, tes ditolak dengan 503 LAYANAN_MATI.',
  dashboard_ramai: 'Dashboard: 1 nilai kritis lewat batas lapor, layanan interfacing mati, 2 QC hari ini belum diinput.',
  dashboard_ramai_rinci: 'Dashboard: sama dengan dashboard_ramai, ditambah kolom USULAN FRONTEND (rincian kritis 42 menit, '
    + 'kritis hari ini, pasien kemarin belum selesai): tampilan setelah backend mengirim rincian.',
  dashboard_aman: 'Dashboard: tidak ada yang perlu ditindak; semua alat aktif tersambung, QC lulus.',
  dashboard_banyak_kritis: 'Dashboard: 3 nilai kritis belum dilaporkan (1 lewat batas), digabung menjadi satu item.',
  dashboard_galat_sebagian: 'Dashboard: /alat/status gagal (500); laporan dan QC normal, bagian lain tetap tampil.',
  dashboard_kosong: 'Dashboard: hari baru, semua angka nol, belum ada TAT, tanpa material QC dan alat.',
  dashboard_galat: 'Dashboard: /laporan/dashboard gagal (500): tiap bagian menampilkan "Coba lagi", banner global tetap tampil.',
  dashboard_memuat: 'Dashboard: laporan, QC, dan status alat tidak pernah menjawab, untuk melihat kerangka memuat tiap bagian.',
  pengguna_no_wa: 'Pengguna: akun contoh dengan dua Dokter PK (dr. Rina punya nomor WhatsApp, dr. Bayu belum). '
    + 'Simpan memakai aturan nomor yang sama dengan backend.',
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
