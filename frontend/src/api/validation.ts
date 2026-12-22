import { api, GalatApi } from './client'
import type {
  LinkOpened, OrderValidationNotes, OtpSent, OtpVerified, PendingValidation, ResendResponse, ResendTarget,
  ValidationLink, ValidationRequestDetail, WaLog,
} from './types'

/** Status WhatsApp di layar lab. Sesi cookie petugas. Lab hanya membaca balasan dokter; tidak ada aksi setujui. */
export const labValidationApi = {
  listPending: (latar = true) => api<PendingValidation[]>('GET', '/validation-requests?status=pending', undefined, { latar }),
  waLogs: (id: number) => api<WaLog[]>('GET', `/validation-requests/${id}/wa-logs`),
  resend: (id: number, target: ResendTarget) => api<ResendResponse>('POST', `/validation-requests/${id}/resend-wa`, { target }),
  /** USULAN FRONTEND: catatan dokter untuk satu order (panel baca-saja di detail hasil). */
  byOrder: (orderId: number) =>
    api<OrderValidationNotes[]>('GET', `/validation-requests?order_id=${orderId}`, undefined, { latar: true }),
}

/**
 * Halaman dokter (/validasi/:token) dibuka dari HP tanpa akun LIS, jadi tidak memakai client utama:
 * - tidak ada cookie sesi; akses memakai Bearer token (dari verifikasi OTP, atau dari membuka tautan saat
 *   otp_required = false) yang hanya disimpan di memori;
 * - 401 TIDAK mengarahkan ke halaman masuk petugas (401 di sini berarti OTP salah atau token habis).
 * Galat tetap berupa GalatApi agar komponen bisa membaca status dan isi body (attempts_left, validated_by).
 * Token tautan dan access token tidak pernah ditulis ke console.
 */
async function dokter<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new GalatApi(0, 'Tidak bisa terhubung ke server. Periksa sinyal atau jaringan HP Anda.')
  }
  const data = await res.json().catch(() => null)
  if (res.ok) return data as T
  const { detail, kode, ...ekstra } = (data ?? {}) as Record<string, unknown>
  const pesan = typeof detail === 'string' ? detail
    : res.status >= 500 ? 'Server laboratorium bermasalah. Coba lagi sebentar.' : `Permintaan gagal (${res.status}).`
  throw new GalatApi(res.status, pesan, typeof kode === 'string' ? kode : null, ekstra)
}

const t = (token: string) => encodeURIComponent(token)

export const doctorApi = {
  link: (token: string) => dokter<ValidationLink>('GET', `/validation-links/${t(token)}`),
  /**
   * USULAN FRONTEND. Dipakai hanya bila tautan aktif dan otp_required bukan true: tukar token tautan dengan
   * access token tanpa OTP. POST (bukan GET) supaya tidak tersimpan di cache, dan backend mencatat setiap pembukaan.
   */
  open: (token: string) => dokter<LinkOpened>('POST', `/validation-links/${t(token)}/open`, {}),
  sendOtp: (token: string) => dokter<OtpSent>('POST', `/validation-links/${t(token)}/otp`, {}),
  /** 401 → GalatApi dengan ekstra.attempts_left. */
  verifyOtp: (token: string, code: string) => dokter<OtpVerified>('POST', `/validation-links/${t(token)}/otp/verify`, { code }),
  /** Dipanggil sekali setelah akses didapat (OTP benar atau tautan dibuka), lalu tiap 10 detik untuk status balasan. Keputusan ada di `decision`. */
  detail: (id: number, access: string) => dokter<ValidationRequestDetail>('GET', `/validation-requests/${id}`, undefined, access),
}
