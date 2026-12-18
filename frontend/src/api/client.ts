import type { Router } from 'vue-router'

export class GalatApi extends Error {
  status: number
  kode: string | null
  ekstra: Record<string, unknown>

  constructor(status: number, message: string, kode: string | null = null, ekstra: Record<string, unknown> = {}) {
    super(message)
    this.status = status
    this.kode = kode
    this.ekstra = ekstra
  }
}

/** Sesi tidak ada/habis. Pengguna sudah diarahkan ke halaman masuk. */
export class SesiHabis extends GalatApi {}

let router: Pick<Router, 'currentRoute' | 'push'> | null = null

export function pasangRouter(r: Pick<Router, 'currentRoute' | 'push'>) {
  router = r
}

function pesanDari(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown })?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail
      .map((d: { loc?: unknown[]; msg?: string }) => `${(d.loc ?? []).filter((x) => x !== 'body').join('.')}: ${d.msg}`)
      .join('; ')
  }
  return status >= 500 ? 'Server bermasalah. Coba lagi, atau hubungi admin.' : `Permintaan gagal (${status}).`
}

export interface OpsiApi {
  /** Polling otomatis: tidak dihitung sebagai aktivitas, jadi tidak memperpanjang sesi. */
  latar?: boolean
}

export async function api<T = unknown>(method: string, path: string, body?: unknown, opsi: OpsiApi = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'lis',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(opsi.latar ? { 'X-Lis-Latar': '1' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new GalatApi(0, 'Tidak bisa terhubung ke server LIS. Periksa jaringan.')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (res.ok) return data as T
  const { detail: _d, kode, ...ekstra } = (data ?? {}) as Record<string, unknown>
  const pesan = pesanDari(data, res.status)
  if (res.status === 401) {
    const sekarang = router?.currentRoute.value
    if (router && sekarang?.name !== 'masuk') {
      // "Sesi berakhir" hanya bila memang ada sesi yang habis; kunjungan pertama (BELUM_MASUK) cukup diarahkan.
      const habis = kode === 'SESI_HABIS' ? { habis: '1' } : {}
      router.push({ name: 'masuk', query: { kembali: sekarang?.fullPath, ...habis } })
      throw new SesiHabis(401, pesan, (kode as string) ?? null, ekstra)
    }
  }
  throw new GalatApi(res.status, pesan, (kode as string) ?? null, ekstra)
}

export const get = <T>(path: string, opsi?: OpsiApi) => api<T>('GET', path, undefined, opsi)
export const post = <T>(path: string, body?: unknown) => api<T>('POST', path, body ?? {})
export const put = <T>(path: string, body?: unknown) => api<T>('PUT', path, body ?? {})
