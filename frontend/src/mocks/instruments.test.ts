// @vitest-environment node
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { effectScope } from 'vue'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GalatApi, get, put } from '@/api/client'
import { instrumentApi, keInput, pantauTes, type InstrumentInput, type TestStage } from '@/api/instruments'
import { panduanGalat } from '@/features/koneksi-alat/popupKoneksi'
import { PESAN_TES_LAIN, useTesKoneksi } from '@/features/koneksi-alat/useTesKoneksi'
import { handlers } from './handlers'
import { LANGKAH_LAMBAT_MS, LANGKAH_MS, resetInstrumentDb } from './instruments'
import { resetScenario, setScenario, type Scenario } from './scenarios'

/**
 * Server sendiri untuk file ini: semua handler mock, lalu SATU penangkap di paling akhir yang mewakili backend asli.
 * Permintaan yang tidak dijawab mock (= di browser akan diteruskan ke backend) tercatat di `keBackend`.
 */
const keBackend: string[] = []
const permintaan: { method: string; path: string }[] = []
const server = setupServer(
  // Kategori dan profil tidak di-mock (sudah ada di backend); di test dijawab di sini.
  http.get('*/api/v1/master/kategori', () => HttpResponse.json([
    { id: 1, nama: 'Hematologi', urutan: 1 }, { id: 2, nama: 'Kimia Klinik', urutan: 2 },
    { id: 3, nama: 'Imunoserologi', urutan: 3 }, { id: 4, nama: 'Urinalisa', urutan: 4 },
  ])),
  http.get('*/api/v1/alat/profil', () => HttpResponse.json([])),
  ...handlers,
  http.all('*/api/v1/*', ({ request }) => {
    keBackend.push(`${request.method} ${new URL(request.url).pathname}`)
    return HttpResponse.json({ detail: 'diteruskan ke backend asli' }, { status: 418 })
  }),
)

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  server.events.on('request:start', ({ request }) => {
    permintaan.push({ method: request.method, path: new URL(request.url).pathname })
  })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.events.removeAllListeners(); server.close(); vi.unstubAllGlobals() })
beforeEach(() => { resetScenario(); resetInstrumentDb(); keBackend.length = 0; permintaan.length = 0 })
afterEach(() => { vi.useRealTimers(); server.resetHandlers() })

const pakai = (s: Scenario) => setScenario(s)
async function galat(p: Promise<unknown>): Promise<GalatApi> {
  try { await p } catch (e) { return e as GalatApi }
  throw new Error('seharusnya gagal')
}
const baru = (c: Partial<InstrumentInput['connection']> & { type: InstrumentInput['connection']['type'] }): InstrumentInput => ({
  name: 'Imunologi 03', kategori_id: 3, model: 'Contoh IM-100', profile: null, protocol: 'astm', direction: 'bi',
  connection: { host: null, port: null, serial_port: null, baud: null, framing: null, allowed_ips: null, ...c },
})
const status = async (id: number) => (await instrumentApi.list()).find((x) => x.id === id)!

// ------------------------------------------------------------------ jam palsu
/** Hanya timer dan Date yang dipalsukan; fetch dan mikrotask MSW tetap berjalan biasa. */
const jamPalsu = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
const maju = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const POLL_MS = 1000
const jumlahGetTes = () => permintaan.filter((p) => p.method === 'GET' && p.path.includes('/connection-tests/')).length

/**
 * Tidak ada polling yang tertinggal: setelah waktu dimajukan 30 detik tidak ada permintaan tes baru dan tidak ada timer
 * tersisa. (Tepat setelah permintaan, undici, yang dipakai MSW untuk menyadap fetch, masih punya timer internalnya
 * sendiri yang lalu habis; karena itu jumlah timer diperiksa setelah waktu dimajukan, bukan seketika.)
 */
async function tidakAdaPollingLagi() {
  const n = jumlahGetTes()
  await maju(30_000)
  expect(jumlahGetTes(), 'permintaan tes setelah berhenti').toBe(n)
  expect(vi.getTimerCount(), 'timer tersisa').toBe(0)
}

/**
 * Jalankan tes lewat composable pop-up, dengan polling 1 detik dan langkah mock 0,9 detik: setiap putaran polling
 * pasti jatuh setelah tepat satu langkah berikutnya, jadi setiap tahap teramati. Tahap berurutan yang sama digabung.
 */
async function jalankan(id: number, batasPutaran = 20) {
  const scope = effectScope()
  const k = scope.run(() => useTesKoneksi({ intervalMs: POLL_MS }))!
  await k.mulai(id)
  await maju(0)
  const tahap: TestStage[] = []
  const catat = () => { const s = k.tes.value?.stage; if (s && tahap.at(-1) !== s) tahap.push(s) }
  catat()
  for (let i = 0; i < batasPutaran && !k.selesai.value; i++) { await maju(POLL_MS); catat() }
  return { k, scope, tahap }
}

describe('mock daftar alat', () => {
  it('data fiktif dengan empat status dan alat FOLDER', async () => {
    const d = await instrumentApi.list()
    expect(d.every((a) => a.model?.startsWith('Contoh'))).toBe(true)
    expect(new Set(d.map((a) => a.status))).toEqual(new Set(['online', 'waiting', 'offline', 'inactive']))
    expect(d.find((a) => a.name === 'Imunologi 01')).toMatchObject({ test_type: 'Imunoserologi', status: 'online' })
    expect(d.some((a) => a.connection.type === 'folder')).toBe(true)
    expect(d.filter((a) => a.connection.type === 'tcp_client').every((a) => a.connection.host?.startsWith('192.168.10.'))).toBe(true)
  })
  it('network_error: daftar gagal jaringan', async () => {
    pakai('network_error')
    await expect(instrumentApi.list()).rejects.toBeTruthy()
  })
})

describe('mock simpan alat', () => {
  it('tambah alat: tampil di daftar dengan status Terputus sampai diuji', async () => {
    const id = await instrumentApi.create(baru({ type: 'tcp_client', host: '192.168.10.23', port: 5000 }))
    const a = await status(id)
    expect(a).toMatchObject({ name: 'Imunologi 03', status: 'offline', kategori_id: 3 })
    expect(a.connection).toMatchObject({ host: '192.168.10.23', port: 5000 })
  })
  it('validasi 422: IPv4, port, port serial, nama', async () => {
    expect((await galat(instrumentApi.create(baru({ type: 'tcp_client', host: '192.168.10.300', port: 5000 })))).status).toBe(422)
    expect((await galat(instrumentApi.create(baru({ type: 'tcp_server', port: 70000 })))).status).toBe(422)
    expect((await galat(instrumentApi.create(baru({ type: 'serial', serial_port: '', baud: 9600, framing: '8N1' })))).status).toBe(422)
    expect((await galat(instrumentApi.create({ ...baru({ type: 'tcp_server', port: 5100 }), name: ' ' }))).status).toBe(422)
  })
  it('ubah alat: setelan baru tersimpan', async () => {
    await instrumentApi.update(103, { ...baru({ type: 'tcp_client', host: '192.168.10.42', port: 5201 }), name: 'Kimia 01' })
    expect((await status(103)).connection).toMatchObject({ host: '192.168.10.42', port: 5201 })
  })
})

describe('mock pemetaan kode alat fiktif (Master data › Alat)', () => {
  it('daftar kosong, simpan berhasil, saran kosong; tidak ada yang sampai ke backend asli', async () => {
    expect(await get(`/master/alat/101/mapping`)).toEqual([])
    const disimpan = await put<unknown[]>(`/master/alat/101/mapping`, [{ kode_alat: 'TSH', test_id: 1, faktor: '1' }])
    expect(disimpan).toHaveLength(1)
    expect(await get(`/master/alat/101/mapping`)).toHaveLength(1)
    expect(await get(`/alat/101/saran-mapping`)).toEqual({ mapping: [], tanpa_pemeriksaan: [] })
    expect(await get(`/master/alat/101`)).toMatchObject({ id: 101, nama: 'Imunologi 01' })
    expect(keBackend).toEqual([])
  })
  it('alat fiktif yang baru ditambahkan juga ditangani mock; kode ganda 422', async () => {
    const id = await instrumentApi.create(baru({ type: 'tcp_server', port: 5300 }))
    expect(await get(`/master/alat/${id}/mapping`)).toEqual([])
    expect((await galat(put(`/master/alat/${id}/mapping`, [
      { kode_alat: 'TSH', test_id: 1, faktor: '1' }, { kode_alat: 'tsh', test_id: 2, faktor: '1' },
    ]))).status).toBe(422)
    expect(keBackend).toEqual([])
  })
  it('endpoint per-alat lain untuk id fiktif dijawab 404 oleh mock, bukan diteruskan', async () => {
    expect((await galat(get(`/alat/102/apa-saja`))).status).toBe(404)
    expect((await galat(get(`/master/alat/102/lainnya`))).status).toBe(404)
    expect(keBackend).toEqual([])
  })
  it('id alat lain (bukan fiktif) diteruskan ke backend asli seperti biasa', async () => {
    await galat(get(`/master/alat/7/mapping`))
    await galat(put(`/master/alat/7/mapping`, []))
    await galat(get(`/alat/7/saran-mapping`))
    await galat(get(`/master/alat/7`))
    expect(keBackend).toEqual([
      'GET /api/v1/master/alat/7/mapping', 'PUT /api/v1/master/alat/7/mapping',
      'GET /api/v1/alat/7/saran-mapping', 'GET /api/v1/master/alat/7',
    ])
  })
})

describe('mock tes koneksi (jam palsu)', () => {
  beforeEach(jamPalsu)

  it('alat_ok: setiap tahap teramati berurutan; alat menjadi Terhubung', async () => {
    pakai('alat_ok')
    const { k, tahap } = await jalankan(103)
    expect(tahap).toEqual(['connecting', 'connected', 'saving', 'done'])
    expect(k.tes.value).toMatchObject({ timeout_seconds: 10, error_code: null })
    expect(k.tes.value!.latency_ms).toBeGreaterThan(0)
    expect(k.tes.value!.connected_at).toBeTruthy()
    expect(k.tes.value!.log.some((x) => x.text.includes('192.168.10.41:5200'))).toBe(true)
    expect((await status(103)).status).toBe('online')
  })
  it('normal: berakhir berhasil juga (mode server dan serial)', async () => {
    expect((await jalankan(102)).tahap).toEqual(['connecting', 'connected', 'saving', 'done'])
    expect((await jalankan(104)).tahap).toEqual(['connecting', 'connected', 'saving', 'done'])
  })
  it('jam dimajukan pelan: tahap tidak melompat sebelum waktunya', async () => {
    const scope = effectScope()
    const k = scope.run(() => useTesKoneksi({ intervalMs: 100 }))!
    await k.mulai(103)
    await maju(0)
    expect(k.tes.value!.stage).toBe('connecting')
    await maju(LANGKAH_MS - 200)
    expect(k.tes.value!.stage).toBe('connecting')
    await maju(200)
    expect(k.tes.value!.stage).toBe('connected')
    await maju(LANGKAH_MS)
    expect(k.tes.value!.stage).toBe('saving')
    await maju(LANGKAH_MS)
    expect(k.tes.value!.stage).toBe('done')
    scope.stop()
  })
  it('ketujuh kode galat: alasan backend berbeda satu sama lain dan berbeda dari penjelasan untuk petugas', async () => {
    const kasus = [
      ['alat_timeout', 103], ['alat_refused', 103], ['alat_unreachable', 103], ['alat_port_terpakai', 102],
      ['alat_serial_tidak_ada', 104], ['alat_serial_ditolak', 104], ['alat_galat_lain', 103],
    ] as const
    const alasan: string[] = []
    for (const [s, id] of kasus) {
      pakai(s)
      const { k, scope } = await jalankan(id)
      const t = k.tes.value!
      const input = keInput((await instrumentApi.list()).find((a) => a.id === id)!)!
      const ringkas = panduanGalat(t.error_code, input).ringkas
      expect(t.error_message, s).not.toBe(ringkas)
      expect(ringkas.toLowerCase(), s).not.toContain(t.error_message!.toLowerCase().slice(0, 20))
      alasan.push(t.error_message!)
      scope.stop()
    }
    expect(new Set(alasan).size).toBe(7)
  })
  it.each([
    ['alat_timeout', 103, 'timeout', 'dari 192.168.10.41:5200 dalam 10 detik'],
    ['alat_refused', 103, 'connection_refused', 'connect(192.168.10.41:5200) gagal: ECONNREFUSED'],
    ['alat_unreachable', 103, 'host_unreachable', 'EHOSTUNREACH'],
    ['alat_port_terpakai', 102, 'port_in_use', 'bind(0.0.0.0:5100) gagal: EADDRINUSE'],
    ['alat_serial_tidak_ada', 104, 'serial_port_not_found', 'open(/dev/ttyUSB0) gagal: ENOENT'],
    ['alat_serial_ditolak', 104, 'serial_permission_denied', 'EACCES'],
    ['alat_galat_lain', 103, 'unknown', 'Konektor berhenti'],
  ] as const)('%s: connecting → failed dengan kode dan alasan; alat Terputus', async (s, id, kode, potongan) => {
    pakai(s)
    const { k, tahap } = await jalankan(id)
    expect(tahap).toEqual(['connecting', 'failed'])
    expect(k.tes.value).toMatchObject({ stage: 'failed', error_code: kode })
    expect(k.tes.value!.error_message).toContain(potongan)
    expect(await status(id)).toMatchObject({ status: 'offline', status_detail: k.tes.value!.error_message })
  })
  it('alat_siap_menerima (LIS sebagai server): connecting → ready, bukan failed; alat Menunggu alat', async () => {
    pakai('alat_siap_menerima')
    const { k, tahap } = await jalankan(102)
    expect(tahap).toEqual(['connecting', 'ready'])
    expect(k.tes.value!.error_code).toBeNull()
    expect((await status(102)).status).toBe('waiting')
  })
  it('alat_lambat: satu langkah 3 detik', async () => {
    pakai('alat_lambat')
    const scope = effectScope()
    const k = scope.run(() => useTesKoneksi({ intervalMs: POLL_MS }))!
    await k.mulai(103)
    await maju(LANGKAH_LAMBAT_MS - POLL_MS)
    expect(k.tes.value!.stage).toBe('connecting')
    await maju(POLL_MS)
    expect(k.tes.value!.stage).toBe('connected')
    scope.stop()
  })

  describe('polling berhenti', () => {
    it.each([
      ['done', 'alat_ok', 103],
      ['ready', 'alat_siap_menerima', 102],
      ['failed', 'alat_refused', 103],
    ] as const)('setelah tahap akhir %s: tidak ada timer dan permintaan lagi', async (akhir, s, id) => {
      pakai(s)
      const { k, scope } = await jalankan(id)
      expect(k.tes.value!.stage).toBe(akhir)
      expect(k.berjalan.value).toBe(false)
      await tidakAdaPollingLagi()
      scope.stop()
    })
    it('setelah tahap akhir cancelled: tidak ada timer dan permintaan lagi', async () => {
      const scope = effectScope()
      const k = scope.run(() => useTesKoneksi({ intervalMs: POLL_MS }))!
      await k.mulai(103)
      await maju(POLL_MS)
      await k.batalkan()
      expect(k.tes.value!.stage).toBe('cancelled')
      await tidakAdaPollingLagi()
      scope.stop()
    })
    it('saat pop-up ditutup (scope dilepas) di tengah tes: interval tidak tertinggal', async () => {
      pakai('alat_lambat')
      const scope = effectScope()
      const k = scope.run(() => useTesKoneksi({ intervalMs: POLL_MS }))!
      await k.mulai(103)
      await maju(POLL_MS)
      const sebelum = jumlahGetTes()
      await maju(POLL_MS)
      expect(jumlahGetTes()).toBe(sebelum + 1) // polling memang masih berjalan
      expect(k.berjalan.value).toBe(true)
      scope.stop()
      await tidakAdaPollingLagi()
    })
    it('pop-up ditutup saat POST belum dijawab: polling tidak pernah dimulai, tes yang terlanjur dibuat dibatalkan', async () => {
      const scope = effectScope()
      const k = scope.run(() => useTesKoneksi({ intervalMs: POLL_MS }))!
      const proses = k.mulai(103)
      scope.stop()
      await proses
      await tidakAdaPollingLagi()
      expect(jumlahGetTes()).toBe(0)
      expect(k.tes.value).toBeNull()
      expect(permintaan.filter((p) => p.method === 'DELETE')).toHaveLength(1)
      // Alat tidak tertahan oleh tes yatim: tes baru bisa langsung dimulai.
      await expect(instrumentApi.startTest(103)).resolves.toMatchObject({ test_id: expect.any(String) })
    })
    it('pantauTes: berhenti() menghentikan polling', async () => {
      const { test_id } = await instrumentApi.startTest(103)
      const onData = vi.fn()
      const p = pantauTes(103, test_id, onData, () => {}, { intervalMs: POLL_MS })
      await maju(0)
      p.berhenti()
      await tidakAdaPollingLagi()
      expect(onData).toHaveBeenCalledTimes(1)
    })
  })

  it('Batalkan: mengirim DELETE lalu tahap cancelled; alat baru tetap tersimpan dengan status Terputus', async () => {
    pakai('alat_lambat')
    const id = await instrumentApi.create(baru({ type: 'tcp_client', host: '192.168.10.23', port: 5000 }))
    const scope = effectScope()
    const k = scope.run(() => useTesKoneksi({ intervalMs: POLL_MS }))!
    await k.mulai(id)
    await maju(POLL_MS)
    expect(k.tes.value!.stage).toBe('connecting')
    const testId = k.tes.value!.test_id
    await k.batalkan()
    expect(permintaan).toContainEqual({ method: 'DELETE', path: `/api/v1/alat/${id}/connection-tests/${testId}` })
    expect(k.tes.value!.stage).toBe('cancelled')
    expect(k.tes.value!.log.at(-1)!.text).toContain('dibatalkan')
    const a = await status(id)
    expect(a).toMatchObject({ name: 'Imunologi 03', status: 'offline' })
    scope.stop()
  })
  it('Batalkan gagal (DELETE 500): pesan tampil, tes tetap dipantau dan masih bisa dibatalkan ulang', async () => {
    pakai('alat_lambat')
    server.use(http.delete('*/api/v1/alat/:id/connection-tests/:testId',
      () => HttpResponse.json({ detail: 'Layanan sibuk.' }, { status: 500 }), { once: true }))
    const scope = effectScope()
    const k = scope.run(() => useTesKoneksi({ intervalMs: POLL_MS }))!
    await k.mulai(103)
    await maju(POLL_MS)
    expect(await k.batalkan()).toBe(false)
    expect(k.galatBatal.value).toBe('Tes belum bisa dibatalkan: Layanan sibuk. Tes masih berjalan.')
    expect(k.tes.value!.stage).toBe('connecting')
    expect(k.berjalan.value).toBe(true)
    expect(k.membatalkan.value).toBe(false)
    const n = jumlahGetTes()
    await maju(POLL_MS)
    expect(jumlahGetTes(), 'polling tetap berjalan').toBe(n + 1)
    // Percobaan kedua berhasil: pesan hilang, tahap cancelled.
    expect(await k.batalkan()).toBe(true)
    expect(k.galatBatal.value).toBeNull()
    expect(k.tes.value!.stage).toBe('cancelled')
    await tidakAdaPollingLagi()
    scope.stop()
  })
  it('Batalkan setelah tahap akhir: tidak mengirim DELETE', async () => {
    const { k, scope } = await jalankan(103)
    await k.batalkan()
    expect(permintaan.some((p) => p.method === 'DELETE')).toBe(false)
    expect(k.tes.value!.stage).toBe('done')
    scope.stop()
  })
  it('alat_layanan_mati: 503 LAYANAN_MATI menjadi hasil gagal service_not_running', async () => {
    pakai('alat_layanan_mati')
    const e = await galat(instrumentApi.startTest(103))
    expect(e).toMatchObject({ status: 503, kode: 'LAYANAN_MATI' })
    const { k, tahap } = await jalankan(103)
    expect(tahap).toEqual(['failed'])
    expect(k.tes.value!.error_code).toBe('service_not_running')
    expect(k.galat.value).toBeNull()
  })
  it('409 bila tes lain masih berjalan (galat di composable, bukan hasil tes); 404; 422 FOLDER', async () => {
    await instrumentApi.startTest(103)
    const scope = effectScope()
    const k = scope.run(() => useTesKoneksi())!
    await k.mulai(103)
    expect(k.tes.value).toBeNull()
    expect(k.galat.value).toEqual({ kode: 'tes_lain', pesan: PESAN_TES_LAIN })
    expect(PESAN_TES_LAIN).toBe('Tes lain sedang berjalan untuk alat ini. Tunggu sampai selesai.')
    expect(k.berjalan.value).toBe(false)
    expect((await galat(instrumentApi.getTest(103, 'tidak-ada'))).status).toBe(404)
    expect((await galat(instrumentApi.startTest(105))).status).toBe(422)
    scope.stop()
  })
  it('gagal jaringan saat polling: polling berhenti dan pesan galat tampil', async () => {
    const scope = effectScope()
    const k = scope.run(() => useTesKoneksi({ intervalMs: POLL_MS }))!
    await k.mulai(103)
    await maju(0)
    pakai('network_error')
    await maju(POLL_MS)
    expect(k.galat.value).toMatchObject({ kode: 'lain' })
    expect(k.galat.value!.pesan).toContain('jaringan')
    expect(k.berjalan.value).toBe(false)
    await tidakAdaPollingLagi()
    scope.stop()
  })
})
