import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { NMessageProvider } from 'naive-ui'
import type { Peran } from '@/api/tipe'
import { resetScenario, setScenario } from '@/mocks/scenarios'
import { server } from '@/mocks/server'
import { resetValidationDb } from '@/mocks/validation'
import { useSesi } from '@/stores/sesi'
import PendingValidationList from './PendingValidationList.vue'

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.close(); vi.unstubAllGlobals() })
beforeEach(() => { resetScenario(); resetValidationDb(); setScenario('wa_failed') })
afterEach(() => { server.resetHandlers(); document.body.innerHTML = '' })

async function pasang(peran: Peran, tunggu = 'WhatsApp gagal terkirim. Hubungi dokter lewat telepon.'): Promise<VueWrapper> {
  const pinia = createPinia()
  setActivePinia(pinia)
  useSesi().pengguna = { id: 1, username: 'contoh', nama: 'Petugas Contoh', peran, wajib_ganti_password: false, alasan_ganti_password: null }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const w = mount(defineComponent({ render: () => h(NMessageProvider, null, () => h(PendingValidationList)) }), {
    global: { plugins: [pinia, [VueQueryPlugin, { queryClient }]] },
    attachTo: document.body,
  })
  await vi.waitFor(() => expect(w.text()).toContain(tunggu))
  return w
}
const tombol = (teks: string) => [...document.querySelectorAll('button')].filter((b) => b.textContent?.includes(teks))

async function bukaRiwayat(w: VueWrapper, selektor: string) {
  await w.find(selektor).findAll('button').find((b) => b.text().includes('Riwayat'))!.trigger('click')
  await vi.waitFor(() => expect(document.body.textContent).toContain('Riwayat WhatsApp'))
  await flushPromises()
}
const bukaRiwayatBarisGagal = (w: VueWrapper) => bukaRiwayat(w, 'tr.gagal[data-id="7010"]')

describe('aturan peran kirim ulang WhatsApp', () => {
  it.each<Peran>(['ANALIS', 'KOORDINATOR'])('%s melihat "Kirim ulang" dan "Kirim ke dokter cadangan" di baris Gagal dan di riwayat', async (peran) => {
    const w = await pasang(peran)
    expect(tombol('Kirim ulang')).toHaveLength(1)
    expect(tombol('Kirim ke dokter cadangan')).toHaveLength(1)
    await bukaRiwayatBarisGagal(w)
    expect(tombol('Kirim ulang')).toHaveLength(2)
    expect(tombol('Kirim ke dokter cadangan')).toHaveLength(2)
    w.unmount()
  })

  it.each<Peran>(['ADMIN', 'DOKTER_PK'])('%s tidak mendapat tombol kirim ulang (disembunyikan), tetapi tetap melihat arahan telepon', async (peran) => {
    const w = await pasang(peran)
    expect(tombol('Kirim ulang')).toHaveLength(0)
    expect(tombol('Kirim ke dokter cadangan')).toHaveLength(0)
    await bukaRiwayatBarisGagal(w)
    expect(tombol('Kirim ulang')).toHaveLength(0)
    expect(tombol('Kirim ke dokter cadangan')).toHaveLength(0)
    // arahan tampil di baris dan di drawer
    expect(document.body.textContent!.split('WhatsApp gagal terkirim. Hubungi dokter lewat telepon.').length - 1).toBe(2)
    w.unmount()
  })
})

describe('balasan WhatsApp dokter di lab', () => {
  it('kolom "Balasan dokter" menampilkan perintah, nomor tersamar, dan catatan', async () => {
    const w = await pasang('ANALIS')
    const sel = w.find('tr[data-id="7004"] [data-kolom="balasan"]').text()
    expect(sel).toContain('SETUJU')
    expect(sel).toContain('0812-****-7890')
    expect(sel).toContain('Catatan: Sesuai klinis.')
    expect(w.find('tr[data-id="7006"] [data-kolom="balasan"]').text()).toContain('Alasan: Volume sampel kurang, mohon ambil ulang.')
    w.unmount()
  })

  it.each<Peran>(['ANALIS', 'KOORDINATOR', 'DOKTER_PK'])(
    '"Balasan tidak dikenali" disorot dengan teks balasan dan arahan telepon, tanpa tombol setujui (%s)', async (peran) => {
      setScenario('reply_unrecognized')
      const w = await pasang(peran, 'Hubungi dokter untuk mengirim ulang sesuai format.')
      expect(w.find('tr.tidak-dikenali[data-id="7001"]').text()).toContain('Balasan tidak dikenali')
      const arahan = w.find('tr.tidak-dikenali.arahan').text()
      expect(arahan).toContain('Oke, nanti saya lihat')
      // Lab tidak boleh menyetujui atas nama dokter: tidak ada tombol setuju/validasi di mana pun.
      expect([...document.querySelectorAll('button, a')].filter((b) => /setuju|validasi/i.test(b.textContent ?? ''))).toHaveLength(0)
      w.unmount()
    })

  it('balasan dari nomor lain tidak mengubah status; riwayat menandainya diabaikan', async () => {
    setScenario('reply_wrong_number')
    const w = await pasang('ANALIS', 'Belum membalas')
    const baris = w.find('tr[data-id="7001"]')
    expect(baris.text()).toContain('Dibaca')
    expect(baris.find('[data-kolom="balasan"]').text()).toContain('Belum membalas')
    await bukaRiwayat(w, 'tr[data-id="7001"]')
    await vi.waitFor(() => expect(document.body.textContent).toContain('Balasan dari nomor tidak dikenal – diabaikan'))
    expect(document.body.textContent).toContain('0857-****-1234')
    w.unmount()
  })
})
