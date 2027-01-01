import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineComponent, inject } from 'vue'
import type { StatusAlatBaru } from '@/api/instruments'
import type { Peringatan } from '@/api/tipe'
import { useSesi } from '@/stores/sesi'
import { laporanDashboardDimuat } from '@/features/dashboard/sinyal'
import { KUNCI_NOTIFIKASI_ALARM } from './jalurNotifikasi'
import AppLayout from './AppLayout.vue'

/**
 * Banner eskalasi dan lencana menu AppLayout, flag kritis-wa MATI (bawaan test). Flag dashboard baru diganti per
 * test: mati = AppLayout seperti sebelum fitur dashboard (pembanding); menyala = keputusan 4 dan 5 (24-12-2026).
 * Flag kritis-wa menyala: AppLayout.kritis-wa.test.ts.
 *
 * Sejak perbaikan tata letak T-01 (29-12-2026) banner berupa satu jalur chip (JalurNotifikasi.vue): chip berteks
 * ringkas, kalimat lengkapnya (sama persis dengan banner lama) ada di teks pembaca layar dan `title`. Urutan: kritis
 * lebih dulu. Chip tidak tampil di halaman tujuannya sendiri.
 */
const flag = vi.hoisted(() => ({ dashboard: false }))
vi.mock('@/features/dashboard/flag', () => ({ get FITUR_DASHBOARD_BARU() { return flag.dashboard } }))

const PERINGATAN: Peringatan = {
  kritis_belum_lapor: 2, kritis_terlambat: 1, batas_menit: 30, revisi_belum_disampaikan: 2,
  pesan_alat_perlu_tindakan: 3, layanan_alat_mati: true,
}
let peringatan: Peringatan = PERINGATAN
const alat = (id: number, status: string | null, aktif = true): StatusAlatBaru => ({
  id, nama: `Alat ${id}`, merk: null, profil: null, profil_nama: null, protokol: 'ASTM', koneksi: 'TCP_CLIENT', host: '10.0.0.1',
  port: '5000', bidirectional: false, aktif, ip_diizinkan: null, status_koneksi: status, status_ket: null, status_waktu: null,
  layanan_hidup: true, pesan_terakhir: null, perlu_tindakan: 0, jumlah_mapping: 0,
})
let statusAlat: StatusAlatBaru[] = []
const diminta: string[] = []

const server = setupServer(
  http.get('*/api/v1/hasil/peringatan', () => HttpResponse.json(peringatan)),
  http.get('*/api/v1/alat/status', () => HttpResponse.json(statusAlat)),
  http.get('*/api/v1/inventory/peringatan', () => HttpResponse.json({ stok_menipis: 0, kedaluwarsa_30_hari: 0, suhu_belum_diisi: 0, pemakaian_tertunda: 0 })),
)
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
  server.events.on('request:start', ({ request }) => { diminta.push(new URL(request.url).pathname) })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.events.removeAllListeners(); server.close(); vi.unstubAllGlobals() })

let w: VueWrapper | null = null
beforeEach(() => { flag.dashboard = false; peringatan = PERINGATAN; statusAlat = []; diminta.length = 0 })
afterEach(() => { w?.unmount(); w = null; laporanDashboardDimuat.value = false; document.body.innerHTML = '' })

async function pasang(path: string, alarm: object | true = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useSesi().pengguna = { id: 7, username: 'contoh', nama: 'Analis Contoh', peran: 'ANALIS', wajib_ganti_password: false, alasan_ganti_password: null }
  const kosong = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/dashboard', name: 'dashboard', component: kosong },
    { path: '/alat', name: 'alat', component: kosong },
    { path: '/hasil', name: 'hasil', component: kosong },
    { path: '/:p(.*)*', name: 'lain', component: kosong },
  ] })
  await router.push(path)
  await router.isReady()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  w = mount(AppLayout, {
    global: { plugins: [pinia, router, [VueQueryPlugin, { queryClient }]], stubs: { RouterLink: RouterLinkStub, AlarmProvider: alarm } },
    attachTo: document.body,
  })
  await flushPromises()
  await flushPromises()
  return w
}
const rapikan = (s: string) => s.replace(/\s+/g, ' ').trim()
const banner = (wr: VueWrapper) => wr.find('.eskalasi')
/** Kalimat lengkap tiap chip (teks pembaca layar, tanpa awalan ": "). */
const butirBanner = (wr: VueWrapper) => wr.findAll('.eskalasi .chip').map((b) => rapikan(b.find('.sr').text()).replace(/^: /, ''))
const isiBanner = (wr: VueWrapper) => wr.findAll('.eskalasi [data-isi]').map((b) => b.attributes('data-isi'))
/** Kalimat banner lama apa adanya, kritis lebih dulu (kesetaraan isi dengan banner sebelum T-01). */
const BANNER_LENGKAP = [
  '1 nilai kritis belum dilaporkan lebih dari 30 menit',
  'Layanan alat tidak berjalan: hasil dari analyzer tidak masuk ke LIS',
  '2 koreksi hasil belum disampaikan ke pengirim',
  '3 pesan dari alat perlu ditindaklanjuti',
]
const RINGKAS = ['Nilai kritis terlambat (1)', 'Layanan alat mati', 'Koreksi belum disampaikan (2)', 'Pesan alat perlu tindakan (3)']
/** Lencana di menu `nama`: angka yang tampil, nada, dan teks untuk pembaca layar. */
function lencana(wr: VueWrapper, nama: string) {
  const menu = wr.findAllComponents(RouterLinkStub).find((l) => (l.props('to') as { name?: string }).name === nama)!
  const l = menu.find('.lencana')
  if (!l.exists()) return null
  return {
    angka: rapikan(l.text().replace(l.find('.sr').text(), '')),
    nada: l.classes().includes('kritis') ? 'kritis' : 'waspada',
    titik: l.classes().includes('titik'),
    judul: l.find('.sr').text(),
  }
}

describe('flag dashboard MATI: sama seperti sebelum fitur dashboard (pembanding)', () => {
  it('banner di dashboard tampil lengkap, walau data dashboard dimuat', async () => {
    laporanDashboardDimuat.value = true
    expect(butirBanner(await pasang('/dashboard'))).toEqual(BANNER_LENGKAP)
  })

  it('lencana Hasil = kritis terlambat + koreksi; Alat lab = pesan alat; tanpa permintaan /alat/status', async () => {
    statusAlat = [alat(103, 'TERPUTUS')]
    const wr = await pasang('/lain')
    expect(lencana(wr, 'hasil')).toEqual({ angka: '3', nada: 'kritis', titik: false, judul: '1 nilai kritis terlambat, 2 koreksi belum disampaikan' })
    expect(lencana(wr, 'alat')).toEqual({ angka: '3', nada: 'kritis', titik: false, judul: 'Layanan alat tidak berjalan' })
    expect(diminta).not.toContain('/api/v1/alat/status')
  })

  it('alat terputus tidak memberi titik di Alat lab', async () => {
    peringatan = { ...PERINGATAN, pesan_alat_perlu_tindakan: 0, layanan_alat_mati: false }
    statusAlat = [alat(103, 'TERPUTUS')]
    expect(lencana(await pasang('/lain'), 'alat')).toBeNull()
  })
})

describe('flag dashboard MENYALA: banner', () => {
  beforeEach(() => { flag.dashboard = true })

  it('dashboard, data dimuat: semua isi sudah punya tempat di dashboard, banner tidak tampil', async () => {
    laporanDashboardDimuat.value = true
    expect(banner(await pasang('/dashboard')).exists()).toBe(false)
  })

  it('dashboard, data gagal / belum dimuat: banner lengkap', async () => {
    expect(butirBanner(await pasang('/dashboard'))).toEqual(BANNER_LENGKAP)
  })

  it('banner lengkap lagi begitu data dashboard gagal diperbarui', async () => {
    laporanDashboardDimuat.value = true
    const wr = await pasang('/dashboard')
    laporanDashboardDimuat.value = false
    await flushPromises()
    expect(butirBanner(wr)).toEqual(BANNER_LENGKAP)
  })

  it('halaman lain: banner lengkap', async () => {
    laporanDashboardDimuat.value = true
    expect(butirBanner(await pasang('/lain'))).toEqual(BANNER_LENGKAP)
  })

  it('tiap butir banner bertanda jenis isinya', async () => {
    const wr = await pasang('/lain')
    expect(isiBanner(wr)).toEqual(['kritis_terlambat', 'layanan_alat_mati', 'revisi_belum_disampaikan', 'pesan_alat_perlu_tindakan'])
    expect(banner(wr).attributes('role')).toBe('alert')
  })
})

describe('T-01 jalur notifikasi satu baris (berlaku dengan dan tanpa flag)', () => {
  for (const nyala of [false, true]) {
    describe(`flag dashboard ${nyala ? 'menyala' : 'mati'}`, () => {
      beforeEach(() => { flag.dashboard = nyala })

      it('kesetaraan: chip berteks ringkas, kalimat lengkap banner lama di teks pembaca layar dan title', async () => {
        const wr = await pasang('/lain')
        const chip = wr.findAll('.eskalasi .chip')
        expect(chip.map((c) => c.find('.ringkas').text())).toEqual(RINGKAS)
        expect(butirBanner(wr)).toEqual(BANNER_LENGKAP)
        expect(chip.map((c) => c.attributes('title'))).toEqual(BANNER_LENGKAP)
      })

      it('tujuan tiap chip sama dengan tautan banner lama', async () => {
        const wr = await pasang('/lain')
        const ke = Object.fromEntries(wr.findAll('.eskalasi [data-isi]').map((c) => [
          c.attributes('data-isi'), wr.findAllComponents(RouterLinkStub).find((l) => l.element === c.element)!.props('to'),
        ]))
        expect(ke).toEqual({
          kritis_terlambat: { name: 'hasil', query: { tahap: 'isi' } },
          layanan_alat_mati: { name: 'alat' },
          revisi_belum_disampaikan: { name: 'hasil', query: { tahap: 'revisi' } },
          pesan_alat_perlu_tindakan: { name: 'alat' },
        })
      })

      it('di Alat lab: chip layanan dan pesan alat tidak diulang', async () => {
        expect(isiBanner(await pasang('/alat'))).toEqual(['kritis_terlambat', 'revisi_belum_disampaikan'])
      })

      it('di Hasil › Perlu diisi (juga /hasil tanpa tahap): chip kritis tidak diulang', async () => {
        expect(isiBanner(await pasang('/hasil?tahap=isi'))).toEqual(['layanan_alat_mati', 'revisi_belum_disampaikan', 'pesan_alat_perlu_tindakan'])
        w!.unmount(); w = null
        expect(isiBanner(await pasang('/hasil'))).toEqual(['layanan_alat_mati', 'revisi_belum_disampaikan', 'pesan_alat_perlu_tindakan'])
      })

      it('di Hasil › Revisi: chip koreksi tidak diulang; tab lain tetap menampilkannya', async () => {
        expect(isiBanner(await pasang('/hasil?tahap=revisi'))).toEqual(['kritis_terlambat', 'layanan_alat_mati', 'pesan_alat_perlu_tindakan'])
        w!.unmount(); w = null
        expect(isiBanner(await pasang('/hasil?tahap=verifikasi')))
          .toEqual(['kritis_terlambat', 'layanan_alat_mati', 'revisi_belum_disampaikan', 'pesan_alat_perlu_tindakan'])
      })

      it('chip dari AlarmProvider masuk ke wadah yang sama, kritis tetap lebih dulu', async () => {
        const alarm = defineComponent({
          setup() {
            const jalur = inject(KUNCI_NOTIFIKASI_ALARM)!
            jalur.value = [{ kunci: 'pantau-baru', ringkas: 'Nilai kritis baru (3)', kalimat: '3 nilai kritis baru belum ditangani analis',
              nada: 'kritis', ke: { name: 'nilai-kritis' } }]
            return () => null
          },
        })
        const wr = await pasang('/lain', alarm)
        expect(wr.findAll('.eskalasi')).toHaveLength(1)
        expect(butirBanner(wr)).toEqual(['3 nilai kritis baru belum ditangani analis', ...BANNER_LENGKAP])
      })
    })
  }
})

describe('flag dashboard MENYALA: lencana menu', () => {
  beforeEach(() => { flag.dashboard = true; peringatan = { ...PERINGATAN, pesan_alat_perlu_tindakan: 0, layanan_alat_mati: false } })

  it('alat aktif terputus: titik merah di Alat lab', async () => {
    statusAlat = [alat(101, 'TERHUBUNG'), alat(103, 'TERPUTUS'), alat(104, 'GALAT')]
    expect(lencana(await pasang('/lain'), 'alat')).toEqual({ angka: '', nada: 'kritis', titik: true, judul: '2 alat terputus' })
  })

  it('terputus dan ada pesan perlu tindakan: angka pesan, merah, keduanya disebut', async () => {
    peringatan = { ...peringatan, pesan_alat_perlu_tindakan: 3 }
    statusAlat = [alat(103, 'TERPUTUS')]
    expect(lencana(await pasang('/lain'), 'alat'))
      .toEqual({ angka: '3', nada: 'kritis', titik: false, judul: '1 alat terputus, 3 pesan alat perlu tindakan' })
  })

  it('alat nonaktif dan alat menunggu tidak dihitung terputus', async () => {
    statusAlat = [alat(102, 'MENUNGGU'), alat(106, 'MATI', false)]
    expect(lencana(await pasang('/lain'), 'alat')).toBeNull()
  })

  it('kritis-wa mati: lencana kritis tetap di Hasil', async () => {
    expect(lencana(await pasang('/lain'), 'hasil'))
      .toEqual({ angka: '3', nada: 'kritis', titik: false, judul: '1 nilai kritis terlambat, 2 koreksi belum disampaikan' })
  })
})
