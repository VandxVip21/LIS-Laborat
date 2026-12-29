// @vitest-environment node
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GalatApi, get, post, put } from '@/api/client'
import { periksaNoWa } from '@/lib/noWa'
import { handlers } from './handlers'
import { resetScenario, setScenario } from './scenarios'
import { resetUserDb, type UserMock } from './users'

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
beforeEach(() => { resetScenario(); resetUserDb(); keBackend.length = 0 })
afterEach(() => server.resetHandlers())

async function galat(p: Promise<unknown>): Promise<GalatApi> {
  try { await p } catch (e) { return e as GalatApi }
  throw new Error('seharusnya gagal')
}
const BARU = { username: 'dr_tono', nama: 'dr. Tono Contoh, Sp.PK', peran: 'DOKTER_PK', password: 'Lab-sehat-2026' }

describe('mock halaman Pengguna', () => {
  it('di luar skenario pengguna_no_wa, /users diteruskan ke backend asli', async () => {
    await galat(get('/users'))
    await galat(put('/users/9002', { no_wa: '081234567890' }))
    expect(keBackend).toEqual(['GET /api/v1/users', 'PUT /api/v1/users/9002'])
  })

  it('pengguna_no_wa: data fiktif dengan dua Dokter PK, satu punya nomor WhatsApp dan satu belum', async () => {
    setScenario('pengguna_no_wa')
    const daftar = await get<UserMock[]>('/users')
    expect(keBackend).toEqual([])
    const dokter = daftar.filter((u) => u.peran === 'DOKTER_PK')
    expect(dokter.map((u) => [u.nama, u.no_wa])).toEqual([
      ['dr. Bayu Contoh, Sp.PK', null],
      ['dr. Rina Contoh, Sp.PK', '628123456789'],
    ])
    expect(daftar.every((u) => /Contoh/.test(u.nama))).toBe(true)
  })

  it('tambah dan ubah menormalkan nomor ke 62xx seperti backend', async () => {
    setScenario('pengguna_no_wa')
    const baru = await post<UserMock>('/users', { ...BARU, no_wa: '0812-3456-7890' })
    expect(baru.no_wa).toBe('6281234567890')
    const diubah = await put<UserMock>(`/users/${baru.id}`, { no_wa: '+62 821 9876 5432' })
    expect(diubah.no_wa).toBe('6282198765432')
    expect((await put<UserMock>(`/users/${baru.id}`, { nama: 'dr. Tono Wijaya, Sp.PK' })).no_wa).toBe('6282198765432')
    expect((await put<UserMock>(`/users/${baru.id}`, { no_wa: '' })).no_wa).toBeNull()
    expect((await get<UserMock[]>('/users')).find((u) => u.id === baru.id)?.nama).toBe('dr. Tono Wijaya, Sp.PK')
  })

  it('format salah: 422 NO_WA_TIDAK_VALID dengan pesan yang sama dengan backend, data tidak berubah', async () => {
    setScenario('pengguna_no_wa')
    const e = await galat(put('/users/9002', { no_wa: '0812' }))
    expect([e.status, e.kode, e.message]).toEqual([422, 'NO_WA_TIDAK_VALID', (periksaNoWa('0812') as { pesan: string }).pesan])
    expect((await get<UserMock[]>('/users')).find((u) => u.id === 9002)?.no_wa).toBe('628123456789')
    const tambah = await galat(post('/users', { ...BARU, no_wa: '+1 202 555 0100' }))
    expect([tambah.status, tambah.kode]).toEqual([422, 'NO_WA_TIDAK_VALID'])
    expect((await get<UserMock[]>('/users')).some((u) => u.username === 'dr_tono')).toBe(false)
  })

  it('nomor yang sama di akun lain: 409 NO_WA_DIPAKAI tanpa menyebut pemilik; nomor sendiri boleh disimpan ulang', async () => {
    setScenario('pengguna_no_wa')
    const dipakai = await galat(put('/users/9003', { no_wa: '0812-3456-789' }))
    expect([dipakai.status, dipakai.kode, dipakai.message]).toEqual([409, 'NO_WA_DIPAKAI', 'Nomor ini sudah terdaftar di akun lain.'])
    expect((await get<UserMock[]>('/users')).find((u) => u.id === 9003)?.no_wa).toBeNull()
    const tambah = await galat(post('/users', { ...BARU, no_wa: '+62 812 3456 789' }))
    expect([tambah.status, tambah.kode]).toEqual([409, 'NO_WA_DIPAKAI'])
    expect((await put<UserMock>('/users/9002', { no_wa: '0812 3456 789' })).no_wa).toBe('628123456789')
  })

  it('nomor hanya untuk Dokter PK: peran lain 422, peran diganti dari Dokter PK melepas nomornya', async () => {
    setScenario('pengguna_no_wa')
    const analis = await galat(post('/users', { ...BARU, peran: 'ANALIS', no_wa: '081234567890' }))
    expect([analis.status, analis.kode]).toEqual([422, 'NO_WA_KHUSUS_DOKTER_PK'])
    const ganti = await galat(put('/users/9002', { peran: 'ANALIS', no_wa: '628123456789' }))
    expect([ganti.status, ganti.kode]).toEqual([422, 'NO_WA_KHUSUS_DOKTER_PK'])
    const diganti = await put<UserMock>('/users/9002', { peran: 'KOORDINATOR' })
    expect([diganti.peran, diganti.no_wa]).toEqual(['KOORDINATOR', null])
    expect((await post<UserMock>('/users', { ...BARU, no_wa: '0812 3456 789' })).no_wa).toBe('628123456789')
  })

  it('username ganda 409 dan password lemah 422, seperti backend', async () => {
    setScenario('pengguna_no_wa')
    expect((await galat(post('/users', { ...BARU, username: 'dr_rina' }))).status).toBe(409)
    const lemah = await galat(post('/users', { ...BARU, password: 'pendek1' }))
    expect([lemah.status, lemah.kode]).toEqual([422, 'PASSWORD_LEMAH'])
  })
})
