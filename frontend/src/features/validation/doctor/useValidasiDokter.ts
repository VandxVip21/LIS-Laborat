import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { GalatApi } from '@/api/client'
import { doctorApi } from '@/api/validation'
import type { ValidationLink, ValidationRequestDetail } from '@/api/types'
import { akhirDariGalat, akhirDariKeputusan, akhirDariTautan, type Akhir } from './alur'

export type Tahap = 'memuat' | 'pembuka' | 'otp' | 'memuat_hasil' | 'hasil' | 'akhir'
export type Sibuk = 'kirim' | 'verifikasi' | null

/** Status balasan WhatsApp ditanya ulang sesering ini selama hasil terbuka. */
export const INTERVAL_STATUS_MS = 10_000

/**
 * Alur halaman dokter, ditentukan oleh `otp_required` dari API tautan:
 * - false atau tidak ada (bawaan, tahap uji coba): tautan dicek → dibuka (POST .../open) → hasil → layar akhir.
 * - true: tautan → kirim OTP → verifikasi → hasil → layar akhir. Komponen OTP tetap ada untuk mode ini.
 * Dokter tidak memutuskan di halaman ini: keputusan dikirim sebagai balasan WhatsApp, dibaca backend, lalu
 * terlihat di sini lewat `detail.decision` dan `detail.doctor_reply` (ditanya ulang tiap 10 detik).
 *
 * Keamanan:
 * - Access token hanya disimpan di variabel modul ini (bukan ref, bukan localStorage/sessionStorage/cookie).
 *   Muat ulang halaman = token hilang = harus OTP lagi (atau, tanpa OTP, tautan dibuka ulang dan tercatat lagi).
 * - Begitu layar akhir tampil, token, id permintaan, dan detail pasien dibuang dari memori dan pembaruan berhenti.
 * - Tidak ada console.log; galat yang ditampilkan hanya pesan dari server, tanpa data pasien.
 */
export function useValidasiDokter(token: string) {
  const tahap = ref<Tahap>('memuat')
  const tautan = ref<ValidationLink | null>(null)
  const nomorTersamar = ref('')
  const sisaKirim = ref(0)
  const sisaPercobaan = ref<number | null>(null)
  const galat = ref<string | null>(null)
  const sibuk = ref<Sibuk>(null)
  const detail = shallowRef<ValidationRequestDetail | null>(null)
  const akhir = shallowRef<Akhir | null>(null)
  /** Waktu (ms) status terakhir berhasil diperbarui. */
  const diperbarui = ref<number | null>(null)
  /** Pembaruan status gagal (mis. sinyal hilang); hasil tetap tampil, dicoba lagi pada detak berikutnya. */
  const galatPembaruan = ref<string | null>(null)

  let akses: string | null = null
  let idPermintaan: number | null = null
  let detak: ReturnType<typeof setInterval> | null = null
  let detakStatus: ReturnType<typeof setInterval> | null = null
  let sedangMemperbarui = false

  function hentikanHitung() {
    if (detak) clearInterval(detak)
    detak = null
  }
  /** Dihitung dari batas waktu, bukan mengurangi 1 per detak: timer HP melambat saat tab di latar belakang. */
  function mulaiHitung(detik: number) {
    hentikanHitung()
    const batas = Date.now() + detik * 1000
    sisaKirim.value = detik
    detak = setInterval(() => {
      sisaKirim.value = Math.max(0, Math.ceil((batas - Date.now()) / 1000))
      if (sisaKirim.value === 0) hentikanHitung()
    }, 1000)
  }

  function hentikanPembaruan() {
    if (detakStatus) clearInterval(detakStatus)
    detakStatus = null
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', saatTerlihat)
  }
  function mulaiPembaruan() {
    hentikanPembaruan()
    detakStatus = setInterval(perbarui, INTERVAL_STATUS_MS)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', saatTerlihat)
  }
  // Kembali dari aplikasi WhatsApp ke browser: langsung tanyakan status, tidak menunggu detak berikutnya.
  function saatTerlihat() {
    if (document.visibilityState === 'visible') void perbarui()
  }

  function selesai(a: Akhir) {
    akses = null
    idPermintaan = null
    detail.value = null
    galat.value = null
    galatPembaruan.value = null
    sibuk.value = null
    hentikanHitung()
    hentikanPembaruan()
    akhir.value = a
    tahap.value = 'akhir'
  }

  const pesan = (e: unknown) => (e instanceof Error ? e.message : 'Terjadi kesalahan. Coba lagi.')

  /** 410 dari server: tanyakan status tautan supaya layar akhir tepat (kedaluwarsa / dipakai / dibatalkan). */
  async function akhirDariTautanTerkini(): Promise<Akhir> {
    try {
      return akhirDariTautan((await doctorApi.link(token)).status) ?? { jenis: 'expired' }
    } catch {
      return { jenis: 'expired' }
    }
  }

  /** Terapkan detail terbaru. Sudah diputuskan orang lain → layar konflik. Mengembalikan false bila berakhir. */
  function terapkan(d: ValidationRequestDetail): boolean {
    const a = akhirDariKeputusan(d.decision)
    if (a) {
      selesai(a)
      return false
    }
    detail.value = d
    diperbarui.value = Date.now()
    galatPembaruan.value = null
    return true
  }

  async function muat() {
    akhir.value = null
    galat.value = null
    tahap.value = 'memuat'
    try {
      const t = await doctorApi.link(token)
      tautan.value = t
      const a = akhirDariTautan(t.status)
      if (a) selesai(a)
      else if (t.otp_required === true) tahap.value = 'pembuka'
      else await buka()
    } catch (e) {
      selesai(akhirDariGalat(e, 'tautan') ?? { jenis: 'jaringan', pesan: pesan(e) })
    }
  }

  /** Tanpa OTP: tukar token tautan dengan access token, lalu langsung muat hasil. */
  async function buka() {
    try {
      const r = await doctorApi.open(token)
      akses = r.access_token
      idPermintaan = r.request_id
    } catch (e) {
      if (e instanceof GalatApi && e.status === 410) return selesai(await akhirDariTautanTerkini())
      return selesai(akhirDariGalat(e, 'tautan') ?? { jenis: 'jaringan', pesan: pesan(e) })
    }
    await muatHasil()
  }

  async function kirimOtp() {
    if (sibuk.value) return
    sibuk.value = 'kirim'
    galat.value = null
    try {
      const r = await doctorApi.sendOtp(token)
      nomorTersamar.value = r.masked_phone
      sisaPercobaan.value = null
      mulaiHitung(r.resend_after_seconds)
      tahap.value = 'otp'
    } catch (e) {
      if (e instanceof GalatApi && e.status === 410) return selesai(await akhirDariTautanTerkini())
      // Kirim ulang dari layar OTP yang gagal jaringan atau dibatasi: tetap di layar OTP, dokter bisa mencoba lagi.
      if (tahap.value === 'otp' && e instanceof GalatApi && (e.status === 0 || e.status === 429)) galat.value = e.message
      else selesai(akhirDariGalat(e, 'tautan') ?? { jenis: 'jaringan', pesan: pesan(e) })
    } finally {
      if (sibuk.value === 'kirim') sibuk.value = null
    }
  }

  async function verifikasi(kode: string) {
    if (sibuk.value) return
    sibuk.value = 'verifikasi'
    galat.value = null
    try {
      const r = await doctorApi.verifyOtp(token, kode)
      akses = r.access_token
      idPermintaan = r.request_id
      sibuk.value = null
      await muatHasil()
    } catch (e) {
      if (e instanceof GalatApi && e.status === 401) {
        const sisa = e.ekstra.attempts_left
        sisaPercobaan.value = typeof sisa === 'number' ? sisa : null
        galat.value = e.message
      } else if (e instanceof GalatApi && e.status === 410) {
        selesai(await akhirDariTautanTerkini())
      } else {
        // Gagal jaringan saat verifikasi: kode masih berlaku, cukup tekan Verifikasi lagi.
        galat.value = pesan(e)
      }
    } finally {
      if (sibuk.value === 'verifikasi') sibuk.value = null
    }
  }

  async function muatHasil() {
    if (akses === null || idPermintaan === null) return selesai({ jenis: 'sesi_habis' })
    tahap.value = 'memuat_hasil'
    try {
      const d = await doctorApi.detail(idPermintaan, akses)
      if (!terapkan(d)) return
      tahap.value = 'hasil'
      mulaiPembaruan()
    } catch (e) {
      selesai(akhirDariGalat(e, 'detail') ?? { jenis: 'jaringan', pesan: pesan(e) })
    }
  }

  /** Tanyakan status terbaru. Gagal jaringan tidak menutup hasil; 401 (sesi habis) dan 410 mengakhiri. */
  async function perbarui() {
    if (tahap.value !== 'hasil' || akses === null || idPermintaan === null || sedangMemperbarui) return
    sedangMemperbarui = true
    try {
      terapkan(await doctorApi.detail(idPermintaan, akses))
    } catch (e) {
      const a = akhirDariGalat(e, 'detail')
      if (a && a.jenis !== 'jaringan') selesai(a)
      else galatPembaruan.value = 'Status belum bisa diperbarui. Dicoba lagi otomatis.'
    } finally {
      sedangMemperbarui = false
    }
  }

  /** Keluar karena tidak aktif. */
  const keluar = () => selesai({ jenis: 'idle' })

  onBeforeUnmount(() => {
    hentikanHitung()
    hentikanPembaruan()
    akses = null
  })

  return {
    tahap, tautan, nomorTersamar, sisaKirim, sisaPercobaan, galat, sibuk, detail, akhir, diperbarui, galatPembaruan,
    kritis: computed(() => (detail.value?.priority ?? tautan.value?.priority) === 'critical'),
    /**
     * Tautan sudah dimuat dan otp_required bukan true (tahap uji coba tanpa OTP).
     * Mengatur label "Mode uji coba" dan teks layar akhir. Selama tautan belum dimuat: false.
     */
    modeUjiCoba: computed(() => tautan.value !== null && tautan.value.otp_required !== true),
    sesiAktif: computed(() => tahap.value === 'hasil'),
    muat, kirimOtp, verifikasi, perbarui, keluar,
  }
}
