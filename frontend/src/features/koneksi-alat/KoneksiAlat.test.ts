import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { NMessageProvider } from 'naive-ui'
import type { Peran } from '@/api/tipe'
import { instrumentApi, keInput, type InstrumentInput, type TestErrorCode } from '@/api/instruments'
import { handlers } from '@/mocks/handlers'
import { LANGKAH_MS, resetInstrumentDb } from '@/mocks/instruments'
import { resetScenario, setScenario, type Scenario } from '@/mocks/scenarios'
import { useSesi } from '@/stores/sesi'
import DialogKoneksi from './DialogKoneksi.vue'
import KoneksiAlat from './KoneksiAlat.vue'
import { panduanGalat, TEKS_STATUS } from './popupKoneksi'
import { PESAN_TES_LAIN } from './useTesKoneksi'

/**
 * Pop-up "Menghubungkan" dipasang lewat KoneksiAlat (daftar → tombol → pop-up → kembali ke daftar), dengan mock alat.
 * Jam dipalsukan (setTimeout/setInterval/Date): langkah mock 0,9 detik dimajukan sesuai kebutuhan. Transisi NModal
 * dibiarkan asli (tidak di-stub) supaya `after-leave` dan pengembalian fokus benar-benar terjadi.
 */
// Batas waktu khusus file ini (bukan global, bukan jeda aplikasi): tiap test menjalankan alur pop-up lengkap dengan
// transisi NModal di jsdom, yang lambat saat semua file berjalan paralel.
vi.setConfig({ testTimeout: 20_000 })

const permintaan: { method: string; path: string }[] = []
const keBackend: string[] = []
const server = setupServer(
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

let w: VueWrapper | null = null
beforeEach(() => {
  resetScenario(); resetInstrumentDb(); permintaan.length = 0; keBackend.length = 0
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'],
  })
})
afterEach(() => {
  w?.unmount(); w = null
  vi.useRealTimers(); server.resetHandlers(); document.body.innerHTML = ''
  expect(keBackend, 'permintaan alat fiktif yang sampai ke backend asli').toEqual([])
})

// ------------------------------------------------------------------ alat bantu
const maju = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/**
 * Ulangi `cek` sampai lulus, dengan jam palsu dimajukan 10 ms tiap putaran. requestAnimationFrame juga dipalsukan,
 * jadi bingkai animasi (transisi buka/tutup NModal) ikut maju bersama jam ini.
 */
async function tunggu(cek: () => void, batas = 150) {
  for (let i = 0; ; i++) {
    try { cek(); return } catch (e) { if (i >= batas) throw e }
    await maju(10)
  }
}
const rapikan = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()
const tombol = (teks: string) => [...document.querySelectorAll('button')].filter((b) => rapikan(b.textContent) === teks)
const satuTombol = (teks: string) => {
  const t = tombol(teks)
  expect(t, `tombol "${teks}"`).toHaveLength(1)
  return t[0]!
}
const dialog = () => document.querySelector<HTMLElement>('.dialog-koneksi')
const tampilan = () => dialog()?.dataset.tampilan
const judulHasil = () => dialog()!.querySelector<HTMLElement>('.hasil h3')!
const statusLangkah = () => [...dialog()!.querySelectorAll('ol.langkah > li')].map((li) => li.className.replace('s-', ''))
const jumlah = (method: string, potongan = '/connection-tests') =>
  permintaan.filter((p) => p.method === method && p.path.includes(potongan)).length
const baris = (id: number) => document.querySelector<HTMLElement>(`tr[data-alat="${id}"]`)

async function pasang(peran: Peran = 'ADMIN') {
  const pinia = createPinia()
  setActivePinia(pinia)
  useSesi().pengguna = { id: 1, username: 'contoh', nama: 'Petugas Contoh', peran, wajib_ganti_password: false, alasan_ganti_password: null }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  w = mount(defineComponent({ render: () => h(NMessageProvider, null, () => h(KoneksiAlat)) }), {
    global: { plugins: [pinia, [VueQueryPlugin, { queryClient }]], stubs: { RouterLink: RouterLinkStub, transition: false } },
    attachTo: document.body,
  })
  await tunggu(() => expect(baris(104)).not.toBeNull())
}

/** Tekan tombol aksi baris seperti pengguna keyboard (fokus dulu, lalu klik), tunggu pop-up muncul. */
async function bukaPopup(teks: string, skenario?: Scenario) {
  if (skenario) setScenario(skenario)
  const pemicu = satuTombol(teks)
  pemicu.focus()
  pemicu.click()
  await tunggu(() => expect(dialog()).not.toBeNull())
  return pemicu
}
async function sampaiTertutup() { await tunggu(() => expect(dialog()).toBeNull()) }
async function inputAlat(id: number): Promise<InstrumentInput> {
  return keInput((await instrumentApi.list()).find((a) => a.id === id)!)!
}

// ------------------------------------------------------------------ hasil
describe('pop-up koneksi: hasil', () => {
  it('berhasil: tiga langkah berurutan, hasil hijau difokus, Selesai menutup, fokus kembali, baris disorot', async () => {
    await pasang()
    const pemicu = await bukaPopup('Hubungkan Kimia 01')
    const d = dialog()!
    expect(d.getAttribute('role')).toBe('dialog')
    expect(d.getAttribute('aria-modal')).toBe('true')
    expect(document.getElementById(d.getAttribute('aria-labelledby')!)!.textContent).toBe('Menghubungkan Kimia 01')
    expect(d.textContent).toContain('Biarkan jendela ini terbuka selama proses berjalan.')
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    const li = d.querySelectorAll('ol.langkah > li')
    expect(rapikan(li[0]!.querySelector('.teks-langkah')!.textContent)).toBe('Menyambungkan koneksi ke 192.168.10.41:5200')
    expect([...li].map((x) => x.querySelector('.status-langkah')!.textContent))
      .toEqual([TEKS_STATUS.berjalan, TEKS_STATUS.menunggu, TEKS_STATUS.menunggu])
    expect(statusLangkah()).toEqual(['berjalan', 'menunggu', 'menunggu'])
    expect(d.querySelector('[aria-live="polite"]')!.textContent).toBe('Langkah 1 dari 3: Menyambungkan koneksi ke 192.168.10.41:5200.')
    expect(d.querySelector('[role="log"]')).not.toBeNull()

    await maju(LANGKAH_MS)
    await tunggu(() => expect(statusLangkah()).toEqual(['selesai', 'selesai', 'menunggu']))
    expect(d.querySelector('.latensi')!.textContent).toBe('38 ms')
    await maju(LANGKAH_MS)
    await tunggu(() => expect(statusLangkah()).toEqual(['selesai', 'selesai', 'berjalan']))
    expect(d.querySelector('[aria-live="polite"]')!.textContent).toBe('Langkah 3 dari 3: Menyimpan pengaturan.')
    await maju(LANGKAH_MS)
    await tunggu(() => expect(tampilan()).toBe('berhasil'))

    expect(judulHasil().textContent).toBe('Berhasil terkoneksi')
    await tunggu(() => expect(document.activeElement).toBe(judulHasil()))
    expect(d.textContent).toContain('Kimia 01 sudah tersambung ke LIS dan pengaturannya tersimpan.')
    const rincian = rapikan(d.querySelector('.rincian')!.textContent)
    expect(rincian).toContain('Alamat192.168.10.41:5200')
    expect(rincian).toContain('ProtokolHL7 v2.x, satu arah')
    expect(rincian).toContain('Waktu respons38 ms')
    expect(d.querySelector('[role="log"]')).toBeNull() // log di balik "Lihat log"
    satuTombol('Lihat log').click()
    await tunggu(() => expect(d.querySelector('[role="log"]')).not.toBeNull())

    satuTombol('Selesai').click()
    await sampaiTertutup()
    expect(document.activeElement).toBe(pemicu)
    await tunggu(() => expect(baris(103)!.classList.contains('disorot')).toBe(true))
    await tunggu(() => expect(baris(103)!.textContent).toContain('Terhubung'))
    // Penanda selain warna, dan pengumuman untuk pembaca layar (toast Naive UI sendiri tidak diumumkan).
    expect(rapikan(baris(103)!.querySelector('[data-baru-terhubung]')!.textContent)).toBe('Baru terhubung')
    const kabar = document.querySelector('[data-kabar-koneksi]')!
    expect(kabar.getAttribute('aria-live')).toBe('polite')
    await tunggu(() => expect(kabar.textContent).toBe('Kimia 01 terhubung.'))
    expect(document.body.textContent).toContain('Kimia 01 terhubung.')
    await maju(5_000)
    await tunggu(() => expect(baris(103)!.classList.contains('disorot')).toBe(false))
    expect(baris(103)!.querySelector('[data-baru-terhubung]')).toBeNull()
    expect(kabar.textContent).toBe('')
  })

  it('siap menerima (LIS sebagai server): kuning, langkah 1 dan 3 selesai, langkah 2 menunggu', async () => {
    await pasang()
    await bukaPopup('Uji koneksi Hematologi 01', 'alat_siap_menerima')
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    expect(rapikan(dialog()!.querySelector('ol.langkah > li')!.textContent)).toContain('Menunggu alat menyambung ke port 5100')
    await maju(LANGKAH_MS * 3)
    await tunggu(() => expect(tampilan()).toBe('siap'))
    expect(dialog()!.getAttribute('role')).toBe('dialog')
    expect(statusLangkah()).toEqual(['selesai', 'menunggu', 'selesai'])
    expect(judulHasil().textContent).toBe('Siap menerima data')
    await tunggu(() => expect(document.activeElement).toBe(judulHasil()))
    expect(dialog()!.querySelector('.hasil')!.textContent).toContain('Jalankan satu sampel atau QC di alat')
    expect(tombol('Coba lagi')).toHaveLength(0)
    satuTombol('Selesai')
  })

  it.each<[Scenario, string, number, TestErrorCode]>([
    ['alat_timeout', 'Hubungkan Kimia 01', 103, 'timeout'],
    ['alat_refused', 'Hubungkan Kimia 01', 103, 'connection_refused'],
    ['alat_unreachable', 'Hubungkan Kimia 01', 103, 'host_unreachable'],
    ['alat_port_terpakai', 'Uji koneksi Hematologi 01', 102, 'port_in_use'],
    ['alat_serial_tidak_ada', 'Hubungkan Urinalisa 01', 104, 'serial_port_not_found'],
    ['alat_serial_ditolak', 'Hubungkan Urinalisa 01', 104, 'serial_permission_denied'],
    ['alat_galat_lain', 'Hubungkan Kimia 01', 103, 'unknown'],
  ])('gagal %s: merah, judul jelas, alasan backend, daftar periksa, Ubah pengaturan dan Coba lagi', async (s, teks, id, kode) => {
    await pasang()
    const panduan = panduanGalat(kode, await inputAlat(id))
    await bukaPopup(teks, s)
    await maju(LANGKAH_MS * 3)
    await tunggu(() => expect(tampilan()).toBe('gagal'))
    const d = dialog()!
    expect(d.getAttribute('role')).toBe('alertdialog')
    expect(d.getAttribute('aria-modal')).toBe('true')
    expect(statusLangkah()).toEqual(['gagal', 'menunggu', 'menunggu'])
    const judul = judulHasil().textContent!
    expect(judul.toLowerCase()).toContain(panduan.judul.toLowerCase())
    if (kode !== 'unknown') expect(judul).toMatch(/^Gagal terhubung: /)
    await tunggu(() => expect(document.activeElement).toBe(judulHasil()))
    const hasil = d.querySelector('.hasil')!
    // Penjelasan sederhana untuk petugas tepat di bawah judul; alasan backend kecil di bawah, berlabel "Detail teknis".
    expect(hasil.querySelector('.penjelasan')!.textContent).toBe(panduan.ringkas)
    expect(hasil.textContent).toContain('Periksa hal berikut')
    expect([...hasil.querySelectorAll('.periksa li')].map((x) => x.textContent)).toEqual(panduan.periksa)
    const teknis = hasil.querySelector('.detail-teknis')!
    expect(teknis.querySelector('.label-teknis')!.textContent).toBe('Detail teknis')
    const alasan = teknis.querySelector('.isi-teknis')!.textContent!
    expect(alasan.length).toBeGreaterThan(10)
    expect(alasan).not.toBe(panduan.ringkas)
    expect(hasil.lastElementChild!.lastElementChild).toBe(teknis) // paling bawah
    satuTombol('Ubah pengaturan')
    satuTombol('Coba lagi')
  })

  it('layanan interfacing mati: diminta menyalakan layanan, tanpa Coba lagi dan Ubah pengaturan', async () => {
    await pasang()
    const panduan = panduanGalat('service_not_running', await inputAlat(103))
    const pemicu = await bukaPopup('Hubungkan Kimia 01', 'alat_layanan_mati')
    await tunggu(() => expect(tampilan()).toBe('gagal'))
    expect(dialog()!.getAttribute('role')).toBe('alertdialog')
    expect(judulHasil().textContent).toBe(panduan.judul)
    expect(dialog()!.textContent).toContain(panduan.ringkas)
    await tunggu(() => expect(document.activeElement).toBe(judulHasil()))
    expect(tombol('Coba lagi')).toHaveLength(0)
    expect(tombol('Ubah pengaturan')).toHaveLength(0)
    satuTombol('Tutup').click()
    await sampaiTertutup()
    expect(document.activeElement).toBe(pemicu)
  })

  it('409 tes lain berjalan: pemberitahuan netral (dialog, bukan alertdialog), tanpa Coba lagi', async () => {
    await pasang()
    await instrumentApi.startTest(103)
    const pemicu = await bukaPopup('Hubungkan Kimia 01')
    await tunggu(() => expect(tampilan()).toBe('galat'))
    const d = dialog()!
    expect(d.getAttribute('role')).toBe('dialog')
    expect(judulHasil().textContent).toBe('Tes lain sedang berjalan')
    expect(d.querySelector('.hasil')!.textContent).toContain(PESAN_TES_LAIN)
    expect(d.querySelector('.hasil')!.classList.contains('h-info')).toBe(true)
    await tunggu(() => expect(document.activeElement).toBe(judulHasil()))
    expect(tombol('Coba lagi')).toHaveLength(0)
    satuTombol('Tutup').click()
    await sampaiTertutup()
    expect(document.activeElement).toBe(pemicu)
  })

  it('Coba lagi menjalankan tes baru; Ubah pengaturan membuka form berisi isian terakhir', async () => {
    await pasang()
    await bukaPopup('Hubungkan Kimia 01', 'alat_refused')
    await maju(LANGKAH_MS)
    await tunggu(() => expect(tampilan()).toBe('gagal'))
    satuTombol('Coba lagi').click()
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    expect(jumlah('POST')).toBe(2)
    await maju(LANGKAH_MS)
    await tunggu(() => expect(tampilan()).toBe('gagal'))
    satuTombol('Ubah pengaturan').click()
    await sampaiTertutup()
    await tunggu(() => expect(document.body.textContent).toContain('Ubah Kimia 01'))
    const nilai = [...document.querySelectorAll('input')].map((i) => i.value)
    expect(nilai).toContain('192.168.10.41')
    expect(nilai).toContain('5200')
  })

  it('ANALIS: hasil gagal tanpa Ubah pengaturan (hanya ADMIN), Coba lagi tetap ada', async () => {
    await pasang('ANALIS')
    await bukaPopup('Hubungkan Kimia 01', 'alat_refused')
    await maju(LANGKAH_MS)
    await tunggu(() => expect(tampilan()).toBe('gagal'))
    expect(tombol('Ubah pengaturan')).toHaveLength(0)
    satuTombol('Coba lagi')
  })
})

// ------------------------------------------------------------------ menutup dan membatalkan
describe('pop-up koneksi: menutup dan membatalkan', () => {
  it('Batalkan: DELETE terkirim, tahap Dibatalkan, pop-up tetap terbuka sampai Tutup; fokus kembali', async () => {
    await pasang()
    const pemicu = await bukaPopup('Hubungkan Kimia 01', 'alat_lambat')
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    satuTombol('Batalkan').click()
    await tunggu(() => expect(tampilan()).toBe('dibatalkan'))
    expect(jumlah('DELETE')).toBe(1)
    expect(statusLangkah()).toEqual(['dibatalkan', 'menunggu', 'menunggu'])
    expect(judulHasil().textContent).toBe('Tes dibatalkan')
    await tunggu(() => expect(document.activeElement).toBe(judulHasil()))
    expect(dialog()!.textContent).toContain('Kimia 01 tetap tersimpan.')
    await maju(3_000)
    expect(dialog()).not.toBeNull()
    satuTombol('Hubungkan lagi')
    satuTombol('Tutup').click()
    await sampaiTertutup()
    expect(document.activeElement).toBe(pemicu)
    expect(baris(103)!.textContent).toContain('Terputus')
  })

  it('X saat tes berjalan = Batalkan (DELETE), Dibatalkan tampil sebentar, lalu tertutup sendiri; fokus kembali', async () => {
    await pasang()
    const pemicu = await bukaPopup('Hubungkan Kimia 01', 'alat_lambat')
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    const x = dialog()!.querySelector<HTMLButtonElement>('button.tutup')!
    expect(x.getAttribute('aria-label')).toBe('Batalkan tes dan tutup')
    x.click()
    await tunggu(() => expect(tampilan()).toBe('dibatalkan'))
    expect(jumlah('DELETE')).toBe(1)
    expect(dialog()).not.toBeNull()
    await maju(1_200)
    await sampaiTertutup()
    expect(document.activeElement).toBe(pemicu)
  })

  it('Escape saat tes berjalan = Batalkan (DELETE) lalu tertutup; fokus kembali', async () => {
    await pasang()
    const pemicu = await bukaPopup('Hubungkan Kimia 01', 'alat_lambat')
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    const sasaran = document.activeElement ?? document.body
    sasaran.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    await tunggu(() => expect(jumlah('DELETE')).toBe(1))
    await tunggu(() => expect(tampilan()).toBe('dibatalkan'))
    await maju(1_200)
    await sampaiTertutup()
    expect(document.activeElement).toBe(pemicu)
  })

  it('klik di luar saat tes berjalan diabaikan (tanpa DELETE); setelah tahap akhir klik di luar menutup', async () => {
    await pasang()
    await bukaPopup('Hubungkan Kimia 01', 'alat_timeout')
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    const klikLuar = () => {
      const mask = document.querySelector<HTMLElement>('.n-modal-mask')!
      for (const jenis of ['mousedown', 'mouseup', 'click']) mask.dispatchEvent(new MouseEvent(jenis, { bubbles: true }))
    }
    klikLuar()
    await maju(2_000)
    expect(dialog()).not.toBeNull()
    expect(tampilan()).toBe('berjalan')
    expect(jumlah('DELETE')).toBe(0)
    await maju(LANGKAH_MS * 3)
    await tunggu(() => expect(tampilan()).toBe('gagal'))
    klikLuar()
    await sampaiTertutup()
    expect(jumlah('DELETE')).toBe(0)
  })

  it('DELETE gagal: pesan tampil, pop-up tetap terbuka dan tes tetap berjalan', async () => {
    server.use(http.delete('*/api/v1/alat/:id/connection-tests/:testId',
      () => HttpResponse.json({ detail: 'Layanan sibuk.' }, { status: 500 })))
    await pasang()
    await bukaPopup('Hubungkan Kimia 01', 'alat_lambat')
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    dialog()!.querySelector<HTMLButtonElement>('button.tutup')!.click()
    await tunggu(() => expect(dialog()!.querySelector('[role="alert"]')).not.toBeNull())
    expect(dialog()!.querySelector('[role="alert"]')!.textContent).toBe('Tes belum bisa dibatalkan: Layanan sibuk. Tes masih berjalan.')
    expect(jumlah('DELETE')).toBe(1)
    await maju(2_000)
    expect(dialog()).not.toBeNull()
    expect(tampilan()).toBe('berjalan')
    satuTombol('Batalkan')
  })
})

// ------------------------------------------------------------------ label tombol X
describe('pop-up koneksi: label tombol X mengikuti keadaan', () => {
  const x = () => dialog()!.querySelector<HTMLButtonElement>('button.tutup')!

  it('saat tes berjalan "Batalkan tes dan tutup"; setelah berhasil "Tutup jendela"', async () => {
    await pasang()
    await bukaPopup('Hubungkan Kimia 01')
    expect(x().getAttribute('aria-label')).toBe('Batalkan tes dan tutup')
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    expect(x().getAttribute('aria-label')).toBe('Batalkan tes dan tutup')
    await maju(LANGKAH_MS * 3)
    await tunggu(() => expect(tampilan()).toBe('berhasil'))
    expect(x().getAttribute('aria-label')).toBe('Tutup jendela')
  })

  it.each<[string, Scenario, string, string]>([
    ['siap menerima', 'alat_siap_menerima', 'Uji koneksi Hematologi 01', 'siap'],
    ['gagal', 'alat_refused', 'Hubungkan Kimia 01', 'gagal'],
    ['layanan mati', 'alat_layanan_mati', 'Hubungkan Kimia 01', 'gagal'],
  ])('setelah tahap akhir %s: "Tutup jendela"', async (_n, skenario, teks, akhir) => {
    await pasang()
    await bukaPopup(teks, skenario)
    await maju(LANGKAH_MS * 3)
    await tunggu(() => expect(tampilan()).toBe(akhir))
    expect(x().getAttribute('aria-label')).toBe('Tutup jendela')
  })

  it('setelah dibatalkan: "Tutup jendela"', async () => {
    await pasang()
    await bukaPopup('Hubungkan Kimia 01', 'alat_lambat')
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    satuTombol('Batalkan').click()
    await tunggu(() => expect(tampilan()).toBe('dibatalkan'))
    expect(x().getAttribute('aria-label')).toBe('Tutup jendela')
  })

  it('409 tes lain berjalan (bukan tes milik pop-up ini): "Tutup jendela"', async () => {
    await pasang()
    await instrumentApi.startTest(103)
    await bukaPopup('Hubungkan Kimia 01')
    await tunggu(() => expect(tampilan()).toBe('galat'))
    expect(x().getAttribute('aria-label')).toBe('Tutup jendela')
  })
})

// ------------------------------------------------------------------ fokus
describe('pop-up koneksi: fokus', () => {
  /**
   * DialogKoneksi dipasang langsung. Keadaan DOM dicatat SEGERA setelah `mount()` (sinkron, sebelum Vue sempat
   * merender ulang): itulah yang dilihat jebakan fokus Naive UI saat aktif.
   */
  async function pasangDialog() {
    const input = await inputAlat(103)
    w = mount(defineComponent({ render: () => h(DialogKoneksi, { target: { id: 103, input }, bolehUbah: true }) }), {
      global: { stubs: { transition: false } },
      attachTo: document.body,
    })
    return {
      tampilan: tampilan(),
      judul: document.getElementById('judul-dialog-koneksi')?.textContent,
      tombol: [...dialog()!.querySelectorAll('footer button')].map((b) => rapikan(b.textContent)),
    }
  }

  it('render pertama sudah tampilan "memulai": judul Menghubungkan, hanya Batalkan, tanpa kilasan Tutup/Hubungkan lagi', async () => {
    setScenario('alat_lambat')
    const awal = await pasangDialog()
    expect(awal).toEqual({ tampilan: 'memulai', judul: 'Menghubungkan Kimia 01', tombol: ['Batalkan'] })
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    expect(jumlah('POST')).toBe(1)
  })

  it('saat dibuka fokus di judul dialog dan tetap di sana ketika tes mulai berjalan (tidak jatuh ke body)', async () => {
    setScenario('alat_lambat')
    await pasangDialog()
    const judul = document.getElementById('judul-dialog-koneksi')!
    await tunggu(() => expect(document.activeElement).toBe(judul))
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    await maju(50)
    expect(document.activeElement).toBe(judul)
  })

  it('Coba lagi: tombol yang ditekan hilang, fokus pindah ke judul dialog (tidak jatuh ke body)', async () => {
    await pasang()
    await bukaPopup('Hubungkan Kimia 01', 'alat_refused')
    await maju(LANGKAH_MS)
    await tunggu(() => expect(tampilan()).toBe('gagal'))
    await tunggu(() => expect(document.activeElement).toBe(judulHasil()))
    const coba = satuTombol('Coba lagi')
    coba.focus()
    expect(document.activeElement).toBe(coba)
    setScenario('alat_lambat') // tes kedua tidak cepat gagal lagi (hasil gagal akan mengambil fokus ke judul hasil)
    coba.click()
    await tunggu(() => expect(tampilan()).toBe('berjalan'))
    await tunggu(() => expect(document.activeElement).toBe(document.getElementById('judul-dialog-koneksi')), 20)
  })
})
