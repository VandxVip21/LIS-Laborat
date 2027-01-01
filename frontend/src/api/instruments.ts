import { api, get, post, put } from './client'
import type { ProfilAlat, StatusAlat } from './tipe'

/**
 * Alat lab untuk fitur "Koneksi alat" (flag VITE_FITUR_KONEKSI_ALAT).
 *
 * Daftar dan simpan memakai endpoint yang SUDAH ADA (`GET /alat/status`, `POST/PUT /master/alat`); adapter di file
 * ini menerjemahkannya ke bentuk `Instrument` yang dipakai layar. Hanya tes koneksi
 * (`/alat/:id/connection-tests`) yang endpoint baru (USULAN FRONTEND, lihat docs/api-requests.md), ditambah kolom
 * `kategori_id` dan framing serial di `port` (`/dev/ttyUSB0@9600:7E1`).
 */

// ------------------------------------------------------------------ bentuk data layar
export type ConnectionType = 'tcp_server' | 'tcp_client' | 'serial' | 'folder'
/** Empat keadaan yang selalu tampil sebagai ikon + teks (keputusan tahap 1): */
export type InstrumentStatus = 'online' | 'waiting' | 'offline' | 'inactive'

export interface InstrumentConnection {
  type: ConnectionType
  /** tcp_client: IP alat. folder: path folder. Lainnya null. */
  host: string | null
  /** tcp_server: port yang dibuka LIS. tcp_client: port alat. */
  port: number | null
  serial_port: string | null
  baud: number | null
  /** Data bit, paritas, stop bit, mis. "8N1" atau "7E1". */
  framing: string | null
  /** tcp_server: IP/jaringan yang boleh menyambung; null = semua. */
  allowed_ips: string | null
}

export interface Instrument {
  id: number
  name: string
  kategori_id: number | null
  /** Jenis pemeriksaan: nama kategori; bila kategori belum diisi, bidang dari profil alat. */
  test_type: string | null
  model: string | null
  profile: string | null
  profile_name: string | null
  connection: InstrumentConnection
  protocol: 'astm' | 'hl7' | 'other'
  /** Nilai protokol apa adanya dari backend, untuk protokol lain (LIS2-A2, FILE, …). */
  protocol_raw: string
  direction: 'bi' | 'uni'
  active: boolean
  status: InstrumentStatus
  /** Keterangan dari layanan interfacing (mis. pesan galat), bila ada. */
  status_detail: string | null
  service_alive: boolean
  last_message_at: string | null
  pending_actions: number
  mapping_count: number
}

/** Isian form tambah/ubah alat. Alat FOLDER tidak diubah lewat form ini (tetap di Master data). */
export interface InstrumentInput {
  name: string
  kategori_id: number | null
  model: string | null
  profile: string | null
  connection: InstrumentConnection & { type: Exclude<ConnectionType, 'folder'> }
  protocol: 'astm' | 'hl7'
  direction: 'bi' | 'uni'
}

export interface Kategori { id: number; nama: string; urutan: number }

/** Baris `GET /alat/status` ditambah kolom baru `kategori_id` (USULAN FRONTEND, boleh belum ada). */
export type StatusAlatBaru = StatusAlat & { kategori_id?: number | null }

/** Isi `POST/PUT /master/alat` (skema `AlatTulis`), ditambah `kategori_id` (USULAN FRONTEND). */
export interface AlatTulis {
  nama: string
  merk: string | null
  kategori_id: number | null
  profil: string | null
  protokol: 'ASTM' | 'HL7'
  koneksi: 'TCP_SERVER' | 'TCP_CLIENT' | 'SERIAL'
  host: string | null
  port: string | null
  bidirectional: boolean
  ip_diizinkan: string | null
}

// ------------------------------------------------------------------ adapter
export const FRAMING_BAWAAN = '8N1'
export const BAUD_BAWAAN = 9600

/** "/dev/ttyUSB0@9600:7E1" → bagian-bagiannya. Baud bawaan 9600 dan framing 8N1 (sama dengan backend sekarang). */
export function parsePortSerial(teks: string | null): { serial_port: string | null; baud: number; framing: string } {
  const [dev = '', sisa = ''] = (teks ?? '').split('@')
  const [baud = '', framing = ''] = sisa.split(':')
  const n = Number(baud)
  return {
    serial_port: dev.trim() || null,
    baud: Number.isInteger(n) && n > 0 ? n : BAUD_BAWAAN,
    framing: /^[5-8][NEOMS][12]$/i.test(framing.trim()) ? framing.trim().toUpperCase() : FRAMING_BAWAAN,
  }
}

/**
 * Kebalikan parsePortSerial. Framing 8N1 TIDAK ditulis: backend sekarang membaca baud dengan int() dari teks setelah
 * "@", jadi "9600:8N1" akan gagal sampai backend mendukung framing. Framing lain tetap ditulis.
 */
export function formatPortSerial(serialPort: string, baud: number, framing: string): string {
  const f = framing.trim().toUpperCase()
  return `${serialPort.trim()}@${baud}${f && f !== FRAMING_BAWAAN ? `:${f}` : ''}`
}

const JENIS: Record<string, ConnectionType> = { TCP_SERVER: 'tcp_server', TCP_CLIENT: 'tcp_client', SERIAL: 'serial', FOLDER: 'folder' }
const KONEKSI_BACKEND: Record<Exclude<ConnectionType, 'folder'>, AlatTulis['koneksi']> = {
  tcp_server: 'TCP_SERVER', tcp_client: 'TCP_CLIENT', serial: 'SERIAL',
}

/** Empat keadaan dari status layanan interfacing (`status_koneksi`, denyut, aktif). */
export function statusDari(a: Pick<StatusAlat, 'aktif' | 'layanan_hidup' | 'status_koneksi' | 'status_ket'>):
  { status: InstrumentStatus; detail: string | null } {
  if (!a.aktif) return { status: 'inactive', detail: null }
  // Layanan mati: status terakhir di database basi; banner "Layanan interfacing tidak berjalan" menjelaskan sebabnya.
  if (!a.layanan_hidup) return { status: 'offline', detail: 'Layanan interfacing tidak berjalan' }
  switch (a.status_koneksi) {
    case 'TERHUBUNG': return { status: 'online', detail: a.status_ket }
    case 'MENUNGGU': return { status: 'waiting', detail: a.status_ket }
    case 'TERPUTUS':
    case 'GALAT': return { status: 'offline', detail: a.status_ket }
    default: return { status: 'offline', detail: a.status_ket || 'Konektor belum berjalan' }
  }
}

function portAngka(p: string | null): number | null {
  const n = Number((p ?? '').trim())
  return Number.isInteger(n) && n > 0 ? n : null
}

export function dariStatusAlat(a: StatusAlatBaru, kategori: Kategori[] = [], profil: ProfilAlat[] = []): Instrument {
  const type = JENIS[a.koneksi] ?? 'tcp_server'
  const serial = type === 'serial' ? parsePortSerial(a.port) : null
  const kategoriId = a.kategori_id ?? null
  const namaKategori = kategoriId !== null ? kategori.find((k) => k.id === kategoriId)?.nama ?? null : null
  const { status, detail } = statusDari(a)
  const proto = a.protokol.toUpperCase()
  return {
    id: a.id,
    name: a.nama,
    kategori_id: kategoriId,
    test_type: namaKategori ?? (a.profil ? profil.find((p) => p.kode === a.profil)?.bidang ?? null : null),
    model: a.merk,
    profile: a.profil,
    profile_name: a.profil_nama,
    connection: {
      type,
      host: type === 'tcp_client' || type === 'folder' ? a.host : null,
      port: type === 'tcp_server' || type === 'tcp_client' ? portAngka(a.port) : null,
      serial_port: serial?.serial_port ?? null,
      baud: serial?.baud ?? null,
      framing: serial?.framing ?? null,
      allowed_ips: type === 'tcp_server' ? a.ip_diizinkan ?? null : null,
    },
    protocol: proto === 'ASTM' ? 'astm' : proto === 'HL7' ? 'hl7' : 'other',
    protocol_raw: a.protokol,
    direction: a.bidirectional ? 'bi' : 'uni',
    active: a.aktif,
    status,
    status_detail: detail,
    service_alive: a.layanan_hidup,
    last_message_at: a.pesan_terakhir,
    pending_actions: a.perlu_tindakan,
    mapping_count: a.jumlah_mapping,
  }
}

/** Isian form → isi `POST/PUT /master/alat`. Field yang tidak dipakai jenis koneksi itu dikosongkan. */
export function keAlatTulis(i: InstrumentInput): AlatTulis {
  const c = i.connection
  const dasar = {
    nama: i.name.trim(),
    merk: i.model?.trim() || null,
    kategori_id: i.kategori_id,
    profil: i.profile || null,
    protokol: i.protocol === 'hl7' ? 'HL7' : 'ASTM',
    koneksi: KONEKSI_BACKEND[c.type],
    bidirectional: i.direction === 'bi',
  } as const
  switch (c.type) {
    case 'tcp_server':
      return { ...dasar, host: null, port: String(c.port ?? ''), ip_diizinkan: c.allowed_ips?.trim() || null }
    case 'tcp_client':
      return { ...dasar, host: (c.host ?? '').trim(), port: String(c.port ?? ''), ip_diizinkan: null }
    case 'serial':
      return { ...dasar, host: null, ip_diizinkan: null,
        port: formatPortSerial(c.serial_port ?? '', c.baud ?? BAUD_BAWAAN, c.framing ?? FRAMING_BAWAAN) }
  }
}

/** Isian form dari alat yang sudah ada (untuk "Ubah"). Null untuk alat FOLDER. */
export function keInput(x: Instrument): InstrumentInput | null {
  if (x.connection.type === 'folder') return null
  return {
    name: x.name, kategori_id: x.kategori_id, model: x.model, profile: x.profile,
    connection: { ...x.connection, type: x.connection.type },
    protocol: x.protocol === 'hl7' ? 'hl7' : 'astm', direction: x.direction,
  }
}

// ------------------------------------------------------------------ tes koneksi (USULAN FRONTEND)
export type TestStage = 'connecting' | 'connected' | 'saving' | 'done' | 'ready' | 'failed' | 'cancelled'
export type TestErrorCode =
  | 'timeout' | 'connection_refused' | 'host_unreachable' | 'port_in_use' | 'serial_port_not_found'
  | 'serial_permission_denied' | 'service_not_running' | 'unknown'

/** Tahap akhir: polling berhenti. `ready` = mode LIS server, port terbuka, alat belum menyambung (bukan gagal). */
export const STAGE_AKHIR: readonly TestStage[] = ['done', 'ready', 'failed', 'cancelled']

export interface ConnectionTestStart { test_id: string; timeout_seconds: number }
export interface ConnectionTest {
  test_id: string
  stage: TestStage
  started_at: string
  timeout_seconds: number
  latency_ms: number | null
  connected_at: string | null
  error_code: TestErrorCode | null
  error_message: string | null
  log: { at: string; text: string }[]
}

// ------------------------------------------------------------------ panggilan API
export const instrumentApi = {
  /** Daftar alat untuk layar. Kategori dan profil hanya untuk nama jenis pemeriksaan: bila gagal, daftar tetap tampil. */
  async list(latar = true): Promise<Instrument[]> {
    const [status, kategori, profil] = await Promise.all([
      get<StatusAlatBaru[]>('/alat/status', { latar }),
      get<Kategori[]>('/master/kategori', { latar }).catch(() => [] as Kategori[]),
      get<ProfilAlat[]>('/alat/profil', { latar }).catch(() => [] as ProfilAlat[]),
    ])
    return status.map((a) => dariStatusAlat(a, kategori, profil))
  },
  /** Baris `GET /alat/status` apa adanya (banner layanan dan daftar memakai satu query yang sama). */
  status: (latar = true) => get<StatusAlatBaru[]>('/alat/status', { latar }),
  kategori: (latar = false) => get<Kategori[]>('/master/kategori', { latar }),
  profil: (latar = false) => get<ProfilAlat[]>('/alat/profil', { latar }),
  /** Mengembalikan id alat; daftar dimuat ulang lewat `list` (bentuk respons `AlatBaca` tidak dipakai langsung). */
  create: async (i: InstrumentInput) => (await post<{ id: number }>('/master/alat', keAlatTulis(i))).id,
  update: async (id: number, i: InstrumentInput) => (await put<{ id: number }>(`/master/alat/${id}`, keAlatTulis(i))).id,
  startTest: (id: number) => post<ConnectionTestStart>(`/alat/${id}/connection-tests`, {}),
  getTest: (id: number, testId: string) =>
    get<ConnectionTest>(`/alat/${id}/connection-tests/${encodeURIComponent(testId)}`, { latar: true }),
  cancelTest: (id: number, testId: string) =>
    api<void>('DELETE', `/alat/${id}/connection-tests/${encodeURIComponent(testId)}`),
}

export interface PantauTes { berhenti(): void }

/**
 * Ikuti perkembangan satu tes koneksi sampai tahap akhir. Sekarang polling tiap `intervalMs` (bawaan 1 detik,
 * tanpa tumpang tindih: permintaan berikutnya baru dijadwalkan setelah yang sebelumnya selesai). Untuk pindah ke SSE,
 * cukup ganti isi fungsi ini; pemanggil hanya bergantung pada `onData`, `onGalat`, dan `berhenti()`.
 */
export function pantauTes(
  id: number, testId: string,
  onData: (t: ConnectionTest) => void, onGalat: (e: unknown) => void,
  { intervalMs = 1000 }: { intervalMs?: number } = {},
): PantauTes {
  let aktif = true
  let jeda: ReturnType<typeof setTimeout> | undefined
  const putaran = async () => {
    if (!aktif) return
    try {
      const t = await instrumentApi.getTest(id, testId)
      if (!aktif) return
      onData(t)
      if (STAGE_AKHIR.includes(t.stage)) { aktif = false; return }
    } catch (e) {
      if (!aktif) return
      aktif = false
      onGalat(e)
      return
    }
    jeda = setTimeout(putaran, intervalMs)
  }
  void putaran()
  return { berhenti() { aktif = false; clearTimeout(jeda) } }
}
