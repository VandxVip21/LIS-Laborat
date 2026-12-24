import { delay, http, HttpResponse } from 'msw'
import type { AlatTulis, ConnectionTest, StatusAlatBaru, TestErrorCode, TestStage } from '@/api/instruments'
import { parsePortSerial } from '@/api/instruments'
import { ipv4Sah, portSah } from '@/lib/jaringan'
import { getScenario, JEDA_MS, type Scenario } from './scenarios'

/**
 * Mock fitur "Koneksi alat" (flag VITE_FITUR_KONEKSI_ALAT, menyala di `npm run dev:mock`).
 *
 * Menjawab endpoint alat yang SUDAH ADA (`GET /alat/status`, `GET/POST/PUT /master/alat`, `GET /alat/pesan`) dengan
 * data fiktif, supaya daftar, form, dan tes koneksi konsisten satu sama lain, dan endpoint baru tes koneksi
 * (USULAN FRONTEND). `/master/kategori` dan `/alat/profil` TIDAK di-mock: keduanya sudah ada di backend, dan
 * kategori_id di data mock mengikuti urutan seed (1 Hematologi, 2 Kimia Klinik, 3 Imunoserologi, 4 Urinalisa).
 *
 * Waktu dipercepat: tiap langkah ±0,9 detik (alat_lambat: 3 detik), walaupun pesan menyebut batas 10 detik seperti
 * backend. Data disusun ulang setiap skenario berganti.
 */
const MENIT = 60_000
const lalu = (m: number) => new Date(Date.now() - m * MENIT).toISOString()
const BATAS_DETIK = 10

type AlatMock = StatusAlatBaru

function awal(): AlatMock[] {
  const dasar = {
    profil: null, profil_nama: null, layanan_hidup: true, perlu_tindakan: 0, ip_diizinkan: null,
    status_waktu: new Date().toISOString(),
  }
  return [
    { ...dasar, id: 101, nama: 'Imunologi 01', merk: 'Contoh IM-100', kategori_id: 3, protokol: 'ASTM', koneksi: 'TCP_CLIENT',
      host: '192.168.10.21', port: '5000', bidirectional: true, aktif: true, status_koneksi: 'TERHUBUNG',
      status_ket: 'Tersambung ke alat 192.168.10.21:5000', pesan_terakhir: lalu(4), jumlah_mapping: 12 },
    { ...dasar, id: 102, nama: 'Hematologi 01', merk: 'Contoh HM-50', kategori_id: 1, protokol: 'ASTM', koneksi: 'TCP_SERVER',
      host: null, port: '5100', ip_diizinkan: '192.168.10.31', bidirectional: true, aktif: true, status_koneksi: 'MENUNGGU',
      status_ket: 'Menunggu alat di port 5100', pesan_terakhir: lalu(95), jumlah_mapping: 18 },
    { ...dasar, id: 103, nama: 'Kimia 01', merk: 'Contoh KK-200', kategori_id: 2, protokol: 'HL7', koneksi: 'TCP_CLIENT',
      host: '192.168.10.41', port: '5200', bidirectional: false, aktif: true, status_koneksi: 'TERPUTUS',
      status_ket: 'Gagal menyambung ke 192.168.10.41:5200: timeout; dicoba lagi', pesan_terakhir: lalu(26 * 60), jumlah_mapping: 9 },
    { ...dasar, id: 104, nama: 'Urinalisa 01', merk: 'Contoh UR-10', kategori_id: 4, protokol: 'ASTM', koneksi: 'SERIAL',
      host: null, port: '/dev/ttyUSB0@9600', bidirectional: false, aktif: true, status_koneksi: 'GALAT',
      status_ket: 'Port serial /dev/ttyUSB0 tidak bisa dibuka: perangkat tidak ditemukan', pesan_terakhir: null, jumlah_mapping: 6 },
    { ...dasar, id: 105, nama: 'Imunologi 02', merk: 'Contoh IM-20', kategori_id: 3, protokol: 'ASTM', koneksi: 'FOLDER',
      host: '/srv/lis/hasil/im20', port: null, bidirectional: false, aktif: true, status_koneksi: 'TERHUBUNG',
      status_ket: 'Memantau folder /srv/lis/hasil/im20', pesan_terakhir: lalu(38), jumlah_mapping: 4 },
    { ...dasar, id: 106, nama: 'Hematologi 02', merk: 'Contoh HM-10', kategori_id: 1, protokol: 'ASTM', koneksi: 'TCP_SERVER',
      host: null, port: '5110', bidirectional: false, aktif: false, status_koneksi: 'MATI',
      status_ket: 'Alat dinonaktifkan', pesan_terakhir: lalu(40 * 24 * 60), jumlah_mapping: 13 },
  ]
}

// ------------------------------------------------------------------ rencana tes koneksi
interface Langkah {
  setelah: number
  stage?: TestStage
  log?: string
  latency?: number
  error?: { code: TestErrorCode; message: string }
}
interface TesMock { id: string; alatId: number; mulai: number; rencana: Langkah[]; dibatalkan: number | null; statusAwal: string | null }

/** Lama satu langkah tes koneksi di mock. Test memajukan waktu dengan vi.useFakeTimers(), bukan mengubah angka ini. */
export const LANGKAH_MS = 900
export const LANGKAH_LAMBAT_MS = 3000
const durasi = (s: Scenario) => (s === 'alat_lambat' ? LANGKAH_LAMBAT_MS : LANGKAH_MS)

/** Skenario → hasil akhir. Skenario selain alat_* berakhir berhasil (mode LIS server: Siap menerima tidak otomatis). */
const GALAT_SKENARIO: Partial<Record<Scenario, TestErrorCode>> = {
  alat_timeout: 'timeout', alat_refused: 'connection_refused', alat_unreachable: 'host_unreachable',
  alat_port_terpakai: 'port_in_use', alat_serial_tidak_ada: 'serial_port_not_found',
  alat_serial_ditolak: 'serial_permission_denied', alat_galat_lain: 'unknown',
}

function alamat(a: AlatMock): string {
  if (a.koneksi === 'TCP_CLIENT') return `${a.host}:${a.port}`
  if (a.koneksi === 'SERIAL') return parsePortSerial(a.port).serial_port ?? ''
  return `port ${a.port}`
}

/**
 * Alasan dari backend (`error_message`), ditulis seperti pesan teknis layanan interfacing: nama panggilan sistem,
 * kode errno, alamat. Di pop-up tampil kecil sebagai "Detail teknis"; penjelasan untuk petugas ada di frontend
 * (popupKoneksi.ts). Ketujuh kode galat tes sengaja punya isi yang jelas berbeda.
 */
function pesanGalat(code: TestErrorCode, a: AlatMock): string {
  const s = parsePortSerial(a.port)
  switch (code) {
    case 'timeout':
      return a.koneksi === 'SERIAL'
        ? `Tidak ada balasan ACK atas ENQ di ${s.serial_port} (${s.baud} ${s.framing}) dalam ${BATAS_DETIK} detik.`
        : `Tidak ada balasan ACK atas ENQ dari ${alamat(a)} dalam ${BATAS_DETIK} detik.`
    case 'connection_refused': return `connect(${alamat(a)}) gagal: ECONNREFUSED, errno 111.`
    case 'host_unreachable': return `connect(${alamat(a)}) gagal: EHOSTUNREACH (no route to host), errno 113.`
    case 'port_in_use': return `bind(0.0.0.0:${a.port}) gagal: EADDRINUSE, errno 98.`
    case 'serial_port_not_found': return `open(${s.serial_port}) gagal: ENOENT (no such file or directory), errno 2.`
    case 'serial_permission_denied': return `open(${s.serial_port}) gagal: EACCES (permission denied), errno 13; pengguna layanan lis bukan anggota grup dialout.`
    case 'service_not_running': return 'Denyut layanan lis-alat terakhir lebih dari 60 detik lalu; antrean tes koneksi tidak diproses.'
    default: return 'Konektor berhenti: ValueError: frame ASTM tanpa checksum (STX 1H|\\^&). Lihat journalctl -u lis-alat.'
  }
}

function langkahAwal(a: AlatMock): string {
  if (a.koneksi === 'TCP_CLIENT') return `Menyambungkan koneksi ke ${a.host}:${a.port}`
  if (a.koneksi === 'SERIAL') {
    const s = parsePortSerial(a.port)
    return `Membuka port ${s.serial_port} (${s.baud} baud, ${s.framing})`
  }
  return `Membuka port ${a.port} dan menunggu alat menyambung`
}

function susunRencana(a: AlatMock, s: Scenario): Langkah[] {
  const T = durasi(s)
  const r: Langkah[] = [
    { setelah: 0, stage: 'connecting', log: 'Tes koneksi diterima layanan interfacing' },
    { setelah: Math.round(T * 0.2), log: langkahAwal(a) },
  ]
  const code = GALAT_SKENARIO[s]
  if (code) {
    const kapan = code === 'timeout' ? T * 3 : code === 'port_in_use' || code.startsWith('serial') ? T * 0.6 : T
    const message = pesanGalat(code, a)
    return [...r, { setelah: Math.round(kapan), stage: 'failed', log: `Gagal: ${message}`, error: { code, message } }]
  }
  if (s === 'alat_siap_menerima' && a.koneksi === 'TCP_SERVER') {
    return [...r,
      { setelah: Math.round(T * 0.6), log: `Port ${a.port} terbuka` },
      { setelah: T * 3, log: `Belum ada sambungan dari alat dalam ${BATAS_DETIK} detik` },
      { setelah: T * 3, stage: 'ready', log: 'Port tetap terbuka; konektor berjalan dengan setelan baru dan pengaturan tersimpan' },
    ]
  }
  const tersambung = a.koneksi === 'TCP_SERVER' ? `Alat tersambung dari ${a.ip_diizinkan?.split(',')[0] ?? '192.168.10.31'}`
    : a.koneksi === 'SERIAL' ? 'Alat membalas ENQ dengan ACK' : 'Sambungan TCP terbuka, alat membalas ENQ dengan ACK'
  return [...r,
    { setelah: Math.round(T * 0.6), log: a.koneksi === 'TCP_SERVER' ? `Port ${a.port} terbuka` : 'Menunggu balasan alat' },
    { setelah: T, stage: 'connected', latency: 38, log: `${tersambung} (38 ms)` },
    { setelah: T * 2, stage: 'saving', log: 'Menjalankan konektor dengan setelan baru' },
    { setelah: T * 3, stage: 'done', log: 'Hasil tes tercatat; konektor berjalan' },
  ]
}

// ------------------------------------------------------------------ penyimpanan memori
let db: { skenario: Scenario; alat: AlatMock[]; tes: Map<string, TesMock>; nomor: number } | null = null

/**
 * Semua id alat fiktif yang pernah dibuat mock, termasuk yang dibuat lewat "Tambah alat" sebelum skenario berganti.
 * Permintaan untuk id ini TIDAK pernah diteruskan ke backend asli (id itu tidak ada di database).
 */
const ID_FIKTIF = new Set<number>()
/** Pemetaan kode alat fiktif yang "disimpan" di Master data › Alat. */
const mapping = new Map<number, unknown[]>()

function data() {
  const s = getScenario()
  if (!db || db.skenario !== s) {
    db = { skenario: s, alat: awal(), tes: new Map(), nomor: db?.nomor ?? 0 }
    db.alat.forEach((a) => ID_FIKTIF.add(a.id))
  }
  return db
}

/** Untuk test: buang data agar disusun ulang dari skenario. */
export function resetInstrumentDb() { db = null; ID_FIKTIF.clear(); mapping.clear() }

/** Id alat fiktif? Id lain dibiarkan lewat ke handler berikutnya atau ke backend asli. */
function fiktif(id: unknown): boolean {
  data()
  return ID_FIKTIF.has(Number(id))
}

function keadaanTes(t: TesMock): ConnectionTest {
  const kini = t.dibatalkan ?? Date.now()
  const hasil: ConnectionTest = {
    test_id: t.id, stage: 'connecting', started_at: new Date(t.mulai).toISOString(), timeout_seconds: BATAS_DETIK,
    latency_ms: null, connected_at: null, error_code: null, error_message: null, log: [],
  }
  for (const l of t.rencana) {
    if (t.mulai + l.setelah > kini) break
    const at = new Date(t.mulai + l.setelah).toISOString()
    if (l.stage) hasil.stage = l.stage
    if (l.log) hasil.log.push({ at, text: l.log })
    if (l.latency !== undefined) { hasil.latency_ms = l.latency; hasil.connected_at = at }
    if (l.error) { hasil.error_code = l.error.code; hasil.error_message = l.error.message }
  }
  if (t.dibatalkan !== null) {
    hasil.stage = 'cancelled'
    hasil.log.push({ at: new Date(t.dibatalkan).toISOString(), text: 'Tes dibatalkan pengguna' })
  }
  terapkan(t, hasil)
  return hasil
}

/** Meniru layanan interfacing: hasil tes mengubah status alat di `GET /alat/status`. */
function terapkan(t: TesMock, h: ConnectionTest) {
  const a = data().alat.find((x) => x.id === t.alatId)
  if (!a) return
  const ubah = (status: string, ket: string) => { a.status_koneksi = status; a.status_ket = ket; a.status_waktu = new Date().toISOString() }
  if (h.stage === 'done') {
    ubah('TERHUBUNG', a.koneksi === 'TCP_CLIENT' ? `Tersambung ke alat ${alamat(a)}`
      : a.koneksi === 'SERIAL' ? `Port serial ${alamat(a)} terbuka` : `Tersambung (port ${a.port})`)
  } else if (h.stage === 'ready') {
    ubah('MENUNGGU', `Menunggu alat di port ${a.port}`)
  } else if (h.stage === 'failed') {
    ubah(a.koneksi === 'TCP_CLIENT' ? 'TERPUTUS' : 'GALAT', h.error_message ?? 'Gagal')
  } else if (h.stage === 'cancelled' && t.statusAwal !== 'TERHUBUNG' && t.statusAwal !== 'MENUNGGU') {
    ubah('TERPUTUS', 'Tes koneksi dibatalkan; belum tersambung')
  }
}

const AKHIR: readonly TestStage[] = ['done', 'ready', 'failed', 'cancelled']

// ------------------------------------------------------------------ validasi (meniru usulan validasi backend)
function periksa(b: Partial<AlatTulis>): string | null {
  if (!b.nama?.trim()) return 'Nama alat wajib diisi.'
  if (b.protokol !== 'ASTM' && b.protokol !== 'HL7') return 'Protokol harus ASTM atau HL7.'
  if (b.koneksi === 'TCP_CLIENT') {
    if (!ipv4Sah(b.host ?? '')) return 'Alamat IP alat tidak valid, contoh 192.168.10.21.'
    if (!portSah(b.port)) return 'Port harus angka 1–65535.'
  } else if (b.koneksi === 'TCP_SERVER') {
    if (!portSah(b.port)) return 'Port harus angka 1–65535.'
  } else if (b.koneksi === 'SERIAL') {
    if (!/^[^@\s]+@\d+(:[5-8][NEOMS][12])?$/i.test(b.port ?? '')) return 'Port serial harus berbentuk /dev/ttyUSB0@9600 atau COM3@9600:7E1.'
  } else {
    return 'Jenis koneksi tidak dikenal.'
  }
  return null
}

function keBaca(a: AlatMock) {
  const { id, nama, merk, kategori_id, protokol, koneksi, host, port, bidirectional, aktif, profil, ip_diizinkan,
    status_koneksi, status_ket, status_waktu } = a
  return { id, nama, merk, kategori_id, protokol, koneksi, host, port, bidirectional, aktif, profil, ip_diizinkan,
    status_koneksi, status_ket, status_waktu }
}

const galat = (status: number, detail: string, kode?: string) => HttpResponse.json({ detail, ...(kode ? { kode } : {}) }, { status })

async function jaringan() {
  // Di test JEDA_MS = 0: tanpa timer sama sekali, supaya test dengan vi.useFakeTimers() tidak tertahan.
  if (JEDA_MS) await delay(JEDA_MS)
  return getScenario() === 'network_error' ? HttpResponse.error() : null
}

export const instrumentHandlers = [
  http.get('*/api/v1/alat/status', async () => {
    const e = await jaringan(); if (e) return e
    const kini = new Date().toISOString()
    return HttpResponse.json(data().alat.map((a) => ({ ...a, status_waktu: kini, layanan_hidup: true })))
  }),
  // Data mock tidak punya pesan alat; tabel pesan di bawah daftar tampil kosong.
  http.get('*/api/v1/alat/pesan', async () => {
    const e = await jaringan(); if (e) return e
    return HttpResponse.json([])
  }),
  http.get('*/api/v1/master/alat', async () => {
    const e = await jaringan(); if (e) return e
    return HttpResponse.json(data().alat.map(keBaca))
  }),
  http.get('*/api/v1/master/alat/:id', async ({ params }) => {
    if (!fiktif(params.id)) return
    const e = await jaringan(); if (e) return e
    const a = data().alat.find((x) => x.id === Number(params.id))
    return a ? HttpResponse.json(keBaca(a)) : galat(404, 'Data tidak ditemukan.')
  }),
  http.post('*/api/v1/master/alat', async ({ request }) => {
    const e = await jaringan(); if (e) return e
    const b = (await request.json()) as Partial<AlatTulis>
    const salah = periksa(b)
    if (salah) return galat(422, salah)
    const d = data()
    d.nomor += 1
    ID_FIKTIF.add(200 + d.nomor)
    const a: AlatMock = {
      id: 200 + d.nomor, nama: b.nama!.trim(), merk: b.merk ?? null, kategori_id: b.kategori_id ?? null,
      profil: b.profil ?? null, profil_nama: null, protokol: b.protokol!, koneksi: b.koneksi!, host: b.host ?? null,
      port: b.port ?? null, bidirectional: !!b.bidirectional, aktif: true, ip_diizinkan: b.ip_diizinkan ?? null,
      status_koneksi: 'TERPUTUS', status_ket: 'Belum tersambung', status_waktu: new Date().toISOString(),
      layanan_hidup: true, pesan_terakhir: null, perlu_tindakan: 0, jumlah_mapping: 0,
    }
    d.alat.push(a)
    return HttpResponse.json(keBaca(a), { status: 201 })
  }),
  http.put('*/api/v1/master/alat/:id', async ({ params, request }) => {
    if (!fiktif(params.id)) return
    const e = await jaringan(); if (e) return e
    const a = data().alat.find((x) => x.id === Number(params.id))
    if (!a) return galat(404, 'Data tidak ditemukan.')
    const b = (await request.json()) as Partial<AlatTulis>
    const gabung = { ...keBaca(a), ...b } as Partial<AlatTulis>
    const salah = a.koneksi === 'FOLDER' && !b.koneksi ? null : periksa(gabung)
    if (salah) return galat(422, salah)
    Object.assign(a, b)
    // Layanan memulai ulang konektor bila setelan berubah; sampai diuji, anggap belum tersambung.
    a.status_koneksi = 'TERPUTUS'
    a.status_ket = 'Setelan diubah; belum tersambung'
    return HttpResponse.json(keBaca(a))
  }),

  // ---------------------------------------------------------------- tes koneksi (USULAN FRONTEND)
  http.post('*/api/v1/alat/:id/connection-tests', async ({ params }) => {
    const e = await jaringan(); if (e) return e
    const d = data()
    const a = d.alat.find((x) => x.id === Number(params.id))
    if (!a) return galat(404, 'Alat tidak ditemukan.')
    if (a.koneksi === 'FOLDER') return galat(422, 'Alat berbasis folder tidak memakai tes koneksi.')
    if (d.skenario === 'alat_layanan_mati') {
      return galat(503, pesanGalat('service_not_running', a), 'LAYANAN_MATI')
    }
    const berjalan = [...d.tes.values()].find((t) => t.alatId === a.id && t.dibatalkan === null
      && !AKHIR.includes(keadaanTes(t).stage))
    if (berjalan) return galat(409, `Tes koneksi lain untuk ${a.nama} sedang berjalan.`)
    d.nomor += 1
    const t: TesMock = { id: `tes-${a.id}-${d.nomor}`, alatId: a.id, mulai: Date.now(), rencana: susunRencana(a, d.skenario),
      dibatalkan: null, statusAwal: a.status_koneksi }
    d.tes.set(t.id, t)
    return HttpResponse.json({ test_id: t.id, timeout_seconds: BATAS_DETIK }, { status: 201 })
  }),
  http.get('*/api/v1/alat/:id/connection-tests/:testId', async ({ params }) => {
    const e = await jaringan(); if (e) return e
    const t = data().tes.get(String(params.testId))
    if (!t || t.alatId !== Number(params.id)) return galat(404, 'Tes koneksi tidak ditemukan.')
    return HttpResponse.json(keadaanTes(t))
  }),
  http.delete('*/api/v1/alat/:id/connection-tests/:testId', async ({ params }) => {
    const e = await jaringan(); if (e) return e
    const t = data().tes.get(String(params.testId))
    if (!t || t.alatId !== Number(params.id)) return galat(404, 'Tes koneksi tidak ditemukan.')
    if (t.dibatalkan === null && !AKHIR.includes(keadaanTes(t).stage)) {
      t.dibatalkan = Date.now()
      keadaanTes(t)
    }
    return new HttpResponse(null, { status: 204 })
  }),

  // ---------------------------------------------------------------- pemetaan kode (Master data › Alat), hanya alat fiktif
  http.get('*/api/v1/master/alat/:id/mapping', async ({ params }) => {
    if (!fiktif(params.id)) return
    const e = await jaringan(); if (e) return e
    return HttpResponse.json(mapping.get(Number(params.id)) ?? [])
  }),
  http.put('*/api/v1/master/alat/:id/mapping', async ({ params, request }) => {
    if (!fiktif(params.id)) return
    const e = await jaringan(); if (e) return e
    const baris = (await request.json()) as { kode_alat: string; test_id: number; faktor: string }[]
    const kode = baris.map((b) => b.kode_alat.trim().toUpperCase())
    if (new Set(kode).size !== kode.length) return galat(422, 'Kode alat yang sama muncul lebih dari sekali.', 'MAPPING_GANDA')
    const tersimpan = baris.map((b) => ({ ...b, test_kode: null }))
    mapping.set(Number(params.id), tersimpan)
    const a = data().alat.find((x) => x.id === Number(params.id))
    if (a) a.jumlah_mapping = tersimpan.length
    return HttpResponse.json(tersimpan)
  }),
  http.get('*/api/v1/alat/:id/saran-mapping', async ({ params }) => {
    if (!fiktif(params.id)) return
    const e = await jaringan(); if (e) return e
    return HttpResponse.json({ mapping: [], tanpa_pemeriksaan: [] })
  }),
  // Jaring pengaman: endpoint per-alat lain untuk id fiktif dijawab di sini, tidak pernah sampai ke backend asli.
  http.all('*/api/v1/alat/:id/*', ({ params }) => {
    if (!fiktif(params.id)) return
    return galat(404, 'Alat contoh (mode mock) tidak punya data ini.')
  }),
  http.all('*/api/v1/master/alat/:id/*', ({ params }) => {
    if (!fiktif(params.id)) return
    return galat(404, 'Alat contoh (mode mock) tidak punya data ini.')
  }),
]
