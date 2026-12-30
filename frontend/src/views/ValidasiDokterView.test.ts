import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { resetScenario, setScenario, type Scenario } from '@/mocks/scenarios'
import { server } from '@/mocks/server'
import { OTP_BENAR, resetValidationDb, simulasikanBalasan } from '@/mocks/validation'
import { INTERVAL_STATUS_MS } from '@/features/validation/doctor/useValidasiDokter'
import ValidasiDokterView from './ValidasiDokterView.vue'

// Hanya setInterval yang dipalsukan: pembaruan status (tiap 10 detik) bisa dimajukan, sedangkan jeda MSW dan
// janji tetap memakai waktu asli.
beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.close(); vi.unstubAllGlobals() })
beforeEach(() => {
  resetScenario(); resetValidationDb()
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
})
afterEach(() => { vi.useRealTimers(); server.resetHandlers(); document.body.innerHTML = '' })

const pasang = () => mount(ValidasiDokterView, { props: { token: 'tok-contoh' }, attachTo: document.body })

/** Bawaan (otp_required = false): tautan dicek lalu hasil langsung tampil. */
async function masukSampaiHasil(skenario: Scenario): Promise<VueWrapper> {
  setScenario(skenario)
  const w = pasang()
  await vi.waitFor(() => expect(w.text()).toContain('Balas lewat WhatsApp'))
  return w
}

/** otp_required = true: kirim OTP → isi kode → hasil. */
async function masukDenganOtp(skenario: Scenario): Promise<VueWrapper> {
  setScenario(skenario)
  const w = pasang()
  await vi.waitFor(() => expect(w.text()).toContain('Kirim kode OTP'))
  await w.findAll('button').find((b) => b.text().includes('Kirim kode OTP'))!.trigger('click')
  await vi.waitFor(() => expect(w.find('#kode-otp').exists()).toBe(true))
  await w.find('#kode-otp').setValue(OTP_BENAR)
  await w.find('form').trigger('submit')
  await vi.waitFor(() => expect(w.text()).toContain('Balas lewat WhatsApp'))
  return w
}

async function majukanSatuDetak() {
  vi.advanceTimersByTime(INTERVAL_STATUS_MS)
  await flushPromises()
}

describe('halaman dokter: akses tanpa OTP (uji coba) dan dengan OTP', () => {
  it('otp_required = false: hasil langsung tampil tanpa langkah OTP, dengan label Mode uji coba', async () => {
    const w = await masukSampaiHasil('critical')
    expect(w.text()).toContain('Pasien Contoh 01')
    expect(w.find('#kode-otp').exists()).toBe(false)
    expect(w.text()).not.toContain('Kirim kode OTP')
    expect(w.find('[data-mode-uji-coba]').text()).toBe('Mode uji coba')
    w.unmount()
  })

  it('otp_required = true (with_otp): layar pembuka dan OTP tetap dipakai, tanpa label Mode uji coba', async () => {
    const w = await masukDenganOtp('with_otp')
    expect(w.text()).toContain('Pasien Contoh 01')
    expect(w.find('[data-mode-uji-coba]').exists()).toBe(false)
    w.unmount()
  })

  it('tanpa OTP, keluar otomatis menawarkan Buka lagi (bukan OTP baru) dan membuka ulang hasil', async () => {
    setScenario('critical')
    const w = pasang()
    await vi.waitFor(() => expect(w.text()).toContain('Balas lewat WhatsApp'))
    // Sesi berakhir di server: pembaruan berikutnya mendapat 401.
    resetValidationDb()
    await majukanSatuDetak()
    await vi.waitFor(() => expect(w.text()).toContain('Sesi validasi berakhir'))
    expect(w.text()).not.toContain('OTP')
    expect(w.text()).not.toContain('Pasien Contoh 01')
    await w.findAll('button').find((b) => b.text() === 'Buka lagi')!.trigger('click')
    await vi.waitFor(() => expect(w.text()).toContain('Balas lewat WhatsApp'))
    w.unmount()
  })
})

describe('halaman dokter: balas lewat WhatsApp', () => {
  it('tombol membuka wa.me ke nomor LIS dengan teks awal berisi kode (ter-encode)', async () => {
    const w = await masukSampaiHasil('waiting_reply')
    const href = (aksi: string) => w.find(`a[data-aksi="${aksi}"]`).attributes('href')
    expect(href('setuju')).toBe('https://wa.me/6281100000000?text=SETUJU%20A7K2%20')
    expect(href('ulang')).toBe('https://wa.me/6281100000000?text=ULANG%20A7K2%20')
    expect(href('catatan')).toBe('https://wa.me/6281100000000?text=CATATAN%20A7K2%20')
    expect(w.find('a[data-aksi="setuju"]').attributes('rel')).toContain('noopener')
    expect(w.find('[data-kode]').text()).toBe('A7K2')
    // Tidak ada tombol keputusan di halaman: keputusan hanya lewat balasan WhatsApp.
    expect(w.findAll('button').filter((b) => /setuju|minta ulang/i.test(b.text()))).toHaveLength(0)
    w.unmount()
  })

  it('status berubah menjadi Disetujui pada pembaruan berikutnya setelah balasan masuk', async () => {
    const w = await masukSampaiHasil('waiting_reply')
    expect(w.text()).toContain('Menunggu balasan Anda')
    simulasikanBalasan(7001, { command: 'approve', note: 'Sesuai klinis.' })
    await flushPromises()
    expect(w.text()).toContain('Menunggu balasan Anda')
    await majukanSatuDetak()
    await vi.waitFor(() => expect(w.text()).toMatch(/Disetujui pukul \d{2}\.\d{2}/))
    expect(w.text()).toContain('Catatan: Sesuai klinis.')
    // Setelah diputuskan, tombol setujui/minta ulang hilang; catatan masih bisa ditambah.
    expect(w.find('a[data-aksi="setuju"]').exists()).toBe(false)
    expect(w.find('a[data-aksi="catatan"]').exists()).toBe(true)
    w.unmount()
  })

  it('balasan tidak dikenali meminta dokter mengirim ulang sesuai format', async () => {
    const w = await masukSampaiHasil('waiting_reply')
    simulasikanBalasan(7001, { command: 'unrecognized', text: 'Oke, nanti saya lihat' })
    await majukanSatuDetak()
    await vi.waitFor(() => expect(w.text()).toContain('Balasan tidak dikenali, silakan kirim ulang sesuai format'))
    expect(w.text()).toContain('Oke, nanti saya lihat')
    w.unmount()
  })

  it('balasan dari nomor lain tidak mengubah status di halaman dokter', async () => {
    const w = await masukSampaiHasil('waiting_reply')
    simulasikanBalasan(7001, { command: 'approve', from_other: true })
    await majukanSatuDetak()
    await flushPromises()
    expect(w.text()).toContain('Menunggu balasan Anda')
    expect(w.find('a[data-aksi="setuju"]').exists()).toBe(true)
    w.unmount()
  })

  it('sudah diputuskan dokter lain: layar akhir tanpa data pasien', async () => {
    setScenario('conflict')
    const w = pasang()
    await vi.waitFor(() => expect(w.text()).toContain('dr. Contoh Lain, Sp.PK'))
    expect(w.text()).not.toContain('Pasien Contoh 01')
    w.unmount()
  })
})
