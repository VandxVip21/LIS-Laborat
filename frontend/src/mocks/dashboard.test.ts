// @vitest-environment node
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GalatApi, get } from '@/api/client'
import { dashboardApi } from '@/api/dashboard'
import type { Peringatan } from '@/api/tipe'
import { itemPerluTindakan, qcBermasalah } from '@/features/dashboard/logika'
import { handlers } from './handlers'
import { resetInstrumentDb } from './instruments'
import { resetScenario, SCENARIO_INFO, setScenario, type Scenario } from './scenarios'

/** Penangkap terakhir mewakili backend asli: permintaan yang tidak dijawab mock tercatat di `keBackend`. */
const keBackend: string[] = []
const server = setupServer(
  ...handlers,
  http.all('*/api/v1/*', ({ request }) => {
    keBackend.push(`${request.method} ${new URL(request.url).pathname}`)
    return HttpResponse.json({ detail: 'diteruskan ke backend asli' }, { status: 418 })
  }),
)

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.close(); vi.unstubAllGlobals() })
beforeEach(() => { resetScenario(); resetInstrumentDb(); keBackend.length = 0 })
afterEach(() => server.resetHandlers())

const DASHBOARD: Scenario[] = ['dashboard_ramai', 'dashboard_ramai_rinci', 'dashboard_aman', 'dashboard_banyak_kritis',
  'dashboard_galat_sebagian', 'dashboard_kosong']

async function muatSemua(s: Scenario) {
  setScenario(s)
  const laporan = await dashboardApi.laporan()
  const qc = await dashboardApi.qcMaterial()
  const alat = await dashboardApi.alatStatus().catch(() => null)
  return { laporan, qc, alat }
}
async function galat(p: Promise<unknown>): Promise<GalatApi> {
  try { await p } catch (e) { return e as GalatApi }
  throw new Error('seharusnya gagal')
}
const jenis = (m: Awaited<ReturnType<typeof muatSemua>>) =>
  itemPerluTindakan({ laporan: m.laporan, alat: m.alat, qc: m.qc, peran: 'ANALIS', kritisWa: false }).map((i) => i.jenis)

describe('mock dashboard', () => {
  it('semua skenario dashboard terdaftar dengan keterangan', () => {
    for (const s of [...DASHBOARD, 'dashboard_galat', 'dashboard_memuat'] as Scenario[]) expect(SCENARIO_INFO[s]).toBeTruthy()
  })

  it('dashboard_ramai: 1 kritis lewat batas, layanan interfacing mati, 2 QC belum diinput', async () => {
    const m = await muatSemua('dashboard_ramai')
    expect(m.laporan.kritis).toMatchObject({ belum_lapor: 1, terlambat: 1 })
    expect(m.laporan.layanan_alat_mati).toBe(true)
    expect(m.laporan.qc).toMatchObject({ belum: 2, diterima: 0, ditolak: 0 })
    expect(m.alat!.every((a) => !a.layanan_hidup)).toBe(true)
    expect(qcBermasalah(m.qc, m.laporan.tanggal).map((q) => q.status)).toEqual(['belum', 'belum'])
    expect(jenis(m)).toEqual(['kritis_terlambat', 'layanan_mati', 'qc'])
    // Bentuk backend sekarang: tanpa kolom usulan.
    expect(m.laporan.kritis.belum_lapor_daftar).toBeNull()
    expect(m.laporan.kritis.hari_ini).toBeNull()
    expect(m.laporan.pasien_belum_selesai_kemarin).toBeNull()
  })

  it('dashboard_ramai_rinci: sama dengan ramai, ditambah kolom usulan (1 kritis 42 menit dengan rincian)', async () => {
    const ramai = await muatSemua('dashboard_ramai')
    const m = await muatSemua('dashboard_ramai_rinci')
    expect(jenis(m)).toEqual(jenis(ramai))
    expect(m.laporan.antrean).toEqual(ramai.laporan.antrean)
    expect(m.laporan.kritis.belum_lapor_daftar).toEqual([expect.objectContaining({
      nama: 'Kalium', no_rm: '00-12-34', ruang: 'ICU', menit: 42, terlambat: true })])
    expect(m.laporan.kritis.hari_ini).toEqual({ jumlah: 3, dilaporkan: 2 })
    expect(m.laporan.pasien_belum_selesai_kemarin).toBe(2)
    const item = itemPerluTindakan({ laporan: m.laporan, alat: m.alat, qc: m.qc, peran: 'ANALIS', kritisWa: false })[0]
    expect(item.judul).toBe('Nilai kritis Kalium belum dilaporkan, sudah 42 menit')
    expect(item.detailTersedia).toBe(true)
  })

  it('dashboard_aman: tidak ada yang perlu ditindak', async () => {
    const m = await muatSemua('dashboard_aman')
    expect(jenis(m)).toEqual([])
    expect(m.laporan.tat.median_menit).not.toBeNull()
    expect(m.laporan.qc.diterima).toBe(m.laporan.qc.material)
  })

  it('dashboard_banyak_kritis: 3 kritis jadi satu item, satu lewat batas', async () => {
    const m = await muatSemua('dashboard_banyak_kritis')
    expect(m.laporan.kritis).toMatchObject({ belum_lapor: 3, terlambat: 1 })
    const item = itemPerluTindakan({ laporan: m.laporan, alat: m.alat, qc: m.qc, peran: 'ANALIS', kritisWa: false })
    expect(item.filter((i) => i.jenis.startsWith('kritis'))).toHaveLength(1)
    expect(item[0].judul).toBe('3 nilai kritis belum dilaporkan')
  })

  it('dashboard_galat_sebagian: /alat/status gagal, endpoint lain normal', async () => {
    setScenario('dashboard_galat_sebagian')
    expect((await galat(dashboardApi.alatStatus())).status).toBe(500)
    const laporan = await dashboardApi.laporan()
    expect(laporan.alat.length).toBeGreaterThan(0)
    expect(Array.isArray(await dashboardApi.qcMaterial())).toBe(true)
    // Alat terputus tetap terbaca dari /laporan/dashboard walau /alat/status gagal.
    const item = itemPerluTindakan({ laporan, alat: null, qc: null, peran: 'ANALIS', kritisWa: false })
    expect(item.map((i) => i.jenis)).toEqual(['kritis', 'alat_terputus'])
  })

  it('dashboard_kosong: semua nol, belum ada TAT, tanpa material QC dan alat', async () => {
    const m = await muatSemua('dashboard_kosong')
    expect(m.laporan.order.total).toBe(0)
    expect(Object.values(m.laporan.antrean).every((n) => n === 0)).toBe(true)
    expect(m.laporan.tat).toEqual({ jumlah: 0, median_menit: null })
    expect(m.laporan.qc.material).toBe(0)
    expect(m.laporan.alat).toEqual([])
    expect(m.qc).toEqual([])
    expect(m.alat).toEqual([])
    expect(jenis(m)).toEqual([])
  })

  it('dashboard_galat: /laporan/dashboard gagal (500); QC, status alat, dan banner global tetap seperti dashboard_ramai', async () => {
    setScenario('dashboard_ramai')
    const ramai = { qc: await dashboardApi.qcMaterial(), p: await get<Peringatan>('/hasil/peringatan') }
    setScenario('dashboard_galat')
    expect((await galat(dashboardApi.laporan())).status).toBe(500)
    expect(await dashboardApi.qcMaterial()).toEqual(ramai.qc)
    expect(await get<Peringatan>('/hasil/peringatan')).toEqual(ramai.p)
    expect((await dashboardApi.alatStatus()).length).toBeGreaterThan(0)
    expect(keBackend).toEqual([])
  })

  it('dashboard_memuat: laporan, QC, dan status alat tidak pernah menjawab (kerangka memuat); banner global menjawab', async () => {
    setScenario('dashboard_memuat')
    const tunggu = (p: Promise<unknown>) =>
      Promise.race([p.then(() => 'menjawab', () => 'gagal'), new Promise((r) => setTimeout(() => r('menunggu'), 300))])
    expect(await Promise.all([tunggu(dashboardApi.laporan()), tunggu(dashboardApi.qcMaterial()), tunggu(dashboardApi.alatStatus())]))
      .toEqual(['menunggu', 'menunggu', 'menunggu'])
    expect((await get<Peringatan>('/hasil/peringatan')).kritis_terlambat).toBe(1)
    expect(keBackend).toEqual([])
  })

  it('/hasil/peringatan (banner global) sejalan dengan /laporan/dashboard', async () => {
    for (const s of DASHBOARD) {
      setScenario(s)
      const l = await dashboardApi.laporan()
      const p = await get<Peringatan>('/hasil/peringatan')
      expect(p.kritis_belum_lapor).toBe(l.kritis.belum_lapor)
      expect(p.kritis_terlambat).toBe(l.kritis.terlambat)
      expect(p.batas_menit).toBe(l.kritis.batas_menit)
      expect(p.revisi_belum_disampaikan).toBe(l.revisi_belum_disampaikan)
      expect(p.layanan_alat_mati).toBe(l.layanan_alat_mati)
      expect(p.pesan_alat_perlu_tindakan).toBe(l.alat.reduce((n, a) => n + a.perlu_tindakan, 0))
    }
  })

  it('data fiktif tanpa nama pasien dan NIK di semua jawaban (no. RM hanya di rincian kritis)', async () => {
    for (const s of DASHBOARD) {
      setScenario(s)
      const isi = [await get('/laporan/dashboard'), await get('/qc/material'), await get('/hasil/peringatan'),
        await get('/alat/status').catch(() => null)]
      const teks = JSON.stringify(isi)
      for (const kunci of ['pasien', 'pasien_nama', 'nama_pasien', 'nik', 'tgl_lahir']) expect(teks).not.toContain(`"${kunci}"`)
      if (s !== 'dashboard_ramai_rinci') expect(teks).not.toContain('"no_rm')
    }
  })

  it('skenario selain dashboard_*: laporan dan QC diteruskan ke backend, status alat tetap dari mock koneksi alat', async () => {
    setScenario('normal')
    await galat(dashboardApi.laporan())
    await galat(dashboardApi.qcMaterial())
    await galat(get('/hasil/peringatan'))
    expect(keBackend).toEqual(['GET /api/v1/laporan/dashboard', 'GET /api/v1/qc/material', 'GET /api/v1/hasil/peringatan'])
    const alat = await dashboardApi.alatStatus()
    expect(alat.map((a) => a.id)).toContain(101)
  })
})
