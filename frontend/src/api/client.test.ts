// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, GalatApi, get, pasangRouter, SesiHabis } from './client'

function balas(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(new Response(status === 204 ? null : JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' },
  }))
}

function routerPalsu(fullPath: string, name = 'hasil-order') {
  return { currentRoute: { value: { fullPath, name } }, push: vi.fn() }
}

afterEach(() => vi.unstubAllGlobals())

describe('api', () => {
  it('401 mengarahkan ke masuk dengan kembali', async () => {
    vi.stubGlobal('fetch', balas(401, { detail: 'Sesi sudah berakhir.', kode: 'SESI_HABIS' }))
    const r = routerPalsu('/hasil/order/5')
    pasangRouter(r as never)
    await expect(api('GET', '/hasil/order/5')).rejects.toBeInstanceOf(SesiHabis)
    expect(r.push).toHaveBeenCalledWith({ name: 'masuk', query: { kembali: '/hasil/order/5', habis: '1' } })
  })

  it('belum pernah masuk (kunjungan pertama) diarahkan ke masuk tanpa pesan sesi berakhir', async () => {
    vi.stubGlobal('fetch', balas(401, { detail: 'Silakan masuk terlebih dahulu.', kode: 'BELUM_MASUK' }))
    const r = routerPalsu('/', undefined as never)
    pasangRouter(r as never)
    await expect(api('GET', '/auth/saya')).rejects.toBeInstanceOf(SesiHabis)
    expect(r.push).toHaveBeenCalledWith({ name: 'masuk', query: { kembali: '/' } })
  })

  it('401 saat sudah di halaman masuk tidak mengarahkan ulang', async () => {
    vi.stubGlobal('fetch', balas(401, { detail: 'x', kode: 'MASUK_GAGAL' }))
    const r = routerPalsu('/masuk', 'masuk')
    pasangRouter(r as never)
    await expect(api('POST', '/auth/masuk', {})).rejects.toBeInstanceOf(GalatApi)
    expect(r.push).not.toHaveBeenCalled()
  })

  it('mengirim header X-Requested-With dan body JSON', async () => {
    const f = balas(200, { ok: true })
    vi.stubGlobal('fetch', f)
    await api('POST', '/order', { a: 1 })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('/api/v1/order')
    expect(init.headers['X-Requested-With']).toBe('lis')
    expect(init.credentials).toBe('same-origin')
    expect(init.body).toBe('{"a":1}')
  })

  it('permintaan latar (polling) memberi header X-Lis-Latar, permintaan biasa tidak', async () => {
    const f = balas(200, [])
    vi.stubGlobal('fetch', f)
    await get('/hasil/daftar?tahap=isi', { latar: true })
    await get('/hasil/daftar?tahap=isi')
    expect(f.mock.calls[0][1].headers['X-Lis-Latar']).toBe('1')
    expect(f.mock.calls[1][1].headers['X-Lis-Latar']).toBeUndefined()
  })

  it('409 melempar GalatApi dengan kode dan data tambahan', async () => {
    vi.stubGlobal('fetch', balas(409, { detail: 'Isi alasan', kode: 'ALASAN_WAJIB', kode_tes: ['HGB'] }))
    const e = await api('POST', '/hasil/order/1', {}).catch((x) => x)
    expect(e).toBeInstanceOf(GalatApi)
    expect([e.status, e.kode, e.message, e.ekstra.kode_tes]).toEqual([409, 'ALASAN_WAJIB', 'Isi alasan', ['HGB']])
  })

  it('422 dari validasi FastAPI diringkas jadi pesan yang terbaca', async () => {
    vi.stubGlobal('fetch', balas(422, { detail: [{ loc: ['body', 'nik'], msg: 'String should match pattern' }] }))
    const e = await api('POST', '/pasien', {}).catch((x) => x)
    expect(e.status).toBe(422)
    expect(e.message).toContain('nik')
  })

  it('204 mengembalikan undefined', async () => {
    vi.stubGlobal('fetch', balas(204, null))
    expect(await api('POST', '/auth/keluar')).toBeUndefined()
  })
})
