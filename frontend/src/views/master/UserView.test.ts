import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { NMessageProvider } from 'naive-ui'
import { handlers } from '@/mocks/handlers'
import { resetScenario, setScenario } from '@/mocks/scenarios'
import { resetUserDb } from '@/mocks/users'
import UserView from './UserView.vue'

// Memasang halaman lengkap dengan Naive UI di jsdom lambat saat semua file berjalan paralel.
vi.setConfig({ testTimeout: 20_000 })

const badanPut: Record<string, unknown>[] = []
const server = setupServer(
  http.get('*/api/v1/pengaturan', () => HttpResponse.json({ batas_akun_tidak_aktif_hari: '90' })),
  ...handlers,
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  server.events.on('request:start', async ({ request }) => {
    if (request.method === 'PUT') badanPut.push(await request.clone().json())
  })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.events.removeAllListeners(); server.close(); vi.unstubAllGlobals() })

let w: VueWrapper | null = null
beforeEach(() => { resetScenario(); resetUserDb(); setScenario('pengguna_no_wa'); badanPut.length = 0 })
afterEach(() => { w?.unmount(); w = null; server.resetHandlers(); document.body.innerHTML = '' })

async function pasang() {
  w = mount(defineComponent({ render: () => h(NMessageProvider, null, () => h(UserView)) }), { attachTo: document.body })
  await vi.waitFor(() => expect(baris('dr. Rina')).toBeTruthy())
}
const baris = (nama: string) => [...document.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes(nama))
const tombol = (akar: ParentNode, teks: string) =>
  [...akar.querySelectorAll('button')].find((b) => b.textContent?.trim() === teks) as HTMLButtonElement
const isianWa = () => document.querySelector<HTMLInputElement>('input[placeholder="0812xxxxxxxx"]')
const umpanWa = () => isianWa()?.closest('.n-form-item')?.querySelector('.n-form-item-feedback-wrapper')
/** Dialog yang sedang terbuka. Dialog yang ditutup tetap ada di DOM dengan display: none. */
const dialog = () => [...document.querySelectorAll<HTMLElement>('.n-modal-container .n-card')].find((d) => d.style.display !== 'none') ?? null

async function ubah(nama: string) {
  tombol(baris(nama)!, 'Ubah').click()
  await vi.waitFor(() => expect(dialog()).not.toBeNull())
}
async function ketik(nilai: string) {
  const i = isianWa()!
  i.value = nilai
  i.dispatchEvent(new Event('input'))
  i.dispatchEvent(new Event('blur'))
  await w!.vm.$nextTick()
}
const simpan = () => tombol(dialog()!, 'Simpan').click()

describe('UserView: No. HP WhatsApp Dokter PK', () => {
  it('tabel hanya menampilkan nomor tersamar, tidak pernah nomor lengkap', async () => {
    await pasang()
    expect(baris('dr. Rina')!.textContent).toContain('6281•••••789')
    expect(document.querySelector('tbody')!.textContent).not.toContain('628123456789')
    const kolomWa = [...document.querySelectorAll('thead th')].findIndex((th) => th.textContent?.trim() === 'No. WhatsApp')
    expect(kolomWa).toBeGreaterThan(-1)
    expect(baris('dr. Bayu')!.querySelectorAll('td')[kolomWa]!.textContent?.trim()).toBe('—')
  })

  it('form Dokter PK menampilkan isian dengan nomor lengkap untuk admin', async () => {
    await pasang()
    await ubah('dr. Rina')
    expect(isianWa()).not.toBeNull()
    expect(isianWa()!.value).toBe('628123456789')
    expect(isianWa()!.closest('.n-form-item')!.textContent).toContain('No. HP WhatsApp')
  })

  it('isian tidak tampil untuk peran lain, dan nomor tidak ikut dikirim', async () => {
    await pasang()
    tombol(document, 'Tambah pengguna').click()
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(isianWa()).toBeNull()
    tombol(dialog()!, 'Batal').click()
    await vi.waitFor(() => expect(dialog()).toBeNull())

    await ubah('Sari Analis')
    expect(isianWa()).toBeNull()
    simpan()
    await vi.waitFor(() => expect(badanPut).toHaveLength(1))
    expect(badanPut[0]).not.toHaveProperty('no_wa')
  })

  it('format salah: pesan galat di bawah kolom, dan tidak ada yang dikirim', async () => {
    await pasang()
    await ubah('dr. Bayu')
    await ketik('0812-abc')
    await vi.waitFor(() => expect(umpanWa()!.textContent).toContain('hanya boleh berisi angka'))
    expect(isianWa()!.getAttribute('aria-invalid')).toBe('true')
    simpan()
    await new Promise((r) => setTimeout(r, 50))
    expect(badanPut).toHaveLength(0)
    expect(dialog()).not.toBeNull()
  })

  it('nomor sah dikirim dalam format 62, lalu tabel menampilkan versi tersamarnya', async () => {
    await pasang()
    await ubah('dr. Bayu')
    await ketik('0812 9999 8888')
    simpan()
    await vi.waitFor(() => expect(badanPut).toHaveLength(1))
    expect(badanPut[0]).toMatchObject({ no_wa: '6281299998888' })
    await vi.waitFor(() => expect(baris('dr. Bayu')!.textContent).toContain('6281•••••888'))
  })

  it('dikosongkan: dikirim null', async () => {
    await pasang()
    await ubah('dr. Rina')
    await ketik('')
    simpan()
    await vi.waitFor(() => expect(badanPut).toHaveLength(1))
    expect(badanPut[0]).toMatchObject({ no_wa: null })
  })

  it('nomor sudah dipakai akun lain (409): pesan di bawah kolom, tanpa menyebut pemiliknya', async () => {
    await pasang()
    await ubah('dr. Bayu')
    await ketik('0812-3456-789') // nomor dr. Rina dalam bentuk lain
    simpan()
    await vi.waitFor(() => expect(umpanWa()!.textContent).toBe('Nomor ini sudah terdaftar di akun lain.'))
    expect(isianWa()!.getAttribute('aria-invalid')).toBe('true')
    expect(dialog()!.querySelector('.galat')).toBeNull()
    expect(dialog()!.textContent).not.toContain('Rina')
    expect(baris('dr. Bayu')!.textContent).toContain('—')
  })

  it('peran diganti dari Dokter PK: peringatan nomor akan dilepas, lalu tabel menampilkan "—"', async () => {
    await pasang()
    await ubah('dr. Rina')
    expect(dialog()!.querySelector('#peringatan-peran-wa')).toBeNull()
    w!.findAllComponents({ name: 'Select' }).at(-1)!.vm.$emit('update:value', 'KOORDINATOR')
    await vi.waitFor(() => expect(dialog()!.querySelector('#peringatan-peran-wa')?.textContent).toContain('6281•••••789'))
    expect(dialog()!.querySelector('#peringatan-peran-wa')!.textContent).toContain('dilepas')
    expect(isianWa()).toBeNull()
    simpan()
    await vi.waitFor(() => expect(badanPut).toHaveLength(1))
    expect(badanPut[0]).toMatchObject({ peran: 'KOORDINATOR' })
    expect(badanPut[0]).not.toHaveProperty('no_wa')
    await vi.waitFor(() => expect(baris('dr. Rina')!.textContent).toContain('Koordinator'))
    expect(baris('dr. Rina')!.textContent).not.toContain('6281•••••789')
  })

  it('galat NO_WA_TIDAK_VALID dari server tampil di bawah kolom, bukan di bawah form', async () => {
    server.use(http.put('*/api/v1/users/:id', () =>
      HttpResponse.json({ detail: 'No. HP WhatsApp ditolak server (contoh).', kode: 'NO_WA_TIDAK_VALID' }, { status: 422 })))
    await pasang()
    await ubah('dr. Rina')
    simpan()
    await vi.waitFor(() => expect(umpanWa()!.textContent).toContain('No. HP WhatsApp ditolak server (contoh).'))
    expect(dialog()!.querySelector('.galat')).toBeNull()
  })
})
