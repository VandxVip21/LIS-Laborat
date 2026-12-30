import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { ref, type Ref } from 'vue'
import type { CriticalCase } from '@/api/types'
import { useSesi } from '@/stores/sesi'
import { useAlarmKritis } from '@/stores/alarmKritis'
import { KUNCI_NOTIFIKASI_ALARM, type ButirNotifikasi } from '@/layouts/jalurNotifikasi'
import AlarmProvider from './AlarmProvider.vue'

/**
 * Chip AlarmProvider di jalur notifikasi global (audit tata letak T-01). Dulu AlarmProvider menyusun banner sendiri
 * (`.pantau`, `.terputus`, `.tertunda`, banner suara kecil) di atas banner AppLayout, sehingga bertumpuk. Sekarang ia
 * hanya mengirim butir ke AppLayout. Kalimat lengkap tiap butir harus sama dengan teks banner lama (kesetaraan).
 */
vi.mock('./flag', async (asli) => ({ ...(await asli<typeof import('./flag')>()), FITUR_KRITIS_WA: true }))
const polling = vi.hoisted(() => ({ kasus: null as unknown as Ref<CriticalCase[]>, galat: null as unknown as Ref<string> }))
vi.mock('@/hooks/usePollingCases', async () => {
  const { computed, ref: r } = await import('vue')
  polling.kasus = r([])
  polling.galat = r('')
  return {
    KUNCI_KASUS_KRITIS: ['critical-cases', 'today'],
    usePollingCases: () => ({ data: computed(() => polling.kasus.value), galat: computed(() => polling.galat.value), memuat: r(false), segarkan: vi.fn() }),
  }
})
const suara = vi.hoisted(() => ({ aktif: null as unknown as Ref<boolean>, aktifkan: vi.fn(async () => true) }))
vi.mock('@/hooks/useAlarmSound', async () => {
  const { ref: r } = await import('vue')
  suara.aktif = r(false)
  return { useAlarmSound: () => ({ aktif: suara.aktif, berbunyi: r(false), didukung: true, aktifkan: suara.aktifkan, mulai: vi.fn(), berhenti: vi.fn() }) }
})
vi.mock('naive-ui', async (asli) => ({ ...(await asli<typeof import('naive-ui')>()), useMessage: () => ({ success: vi.fn(), error: vi.fn() }) }))

const kasus = (id: number, status: CriticalCase['status']): CriticalCase => ({
  id, status, patient: { name: `Pasien Contoh ${id}`, mrn: `CONTOH-${id}`, ward: 'IGD' }, parameter: 'Kalium', value: '6.9', unit: 'mmol/L',
  critical_low: 2.8, critical_high: 6.2, resulted_at: '2026-12-29T01:00:00Z', handled_at: null, reported_at: null,
  doctor_validated_at: null, escalation_due_at: status === 'escalated' ? '2026-12-29T01:30:00Z' : null,
})

let w: VueWrapper | null = null
let jalur: Ref<ButirNotifikasi[]>
beforeEach(() => { polling.kasus.value = []; polling.galat.value = ''; suara.aktif.value = false; suara.aktifkan.mockClear() })
afterEach(() => { w?.unmount(); w = null; document.body.innerHTML = '' })

async function pasang(peran: 'ADMIN' | 'ANALIS', opsi: { tanpaJalur?: boolean } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useSesi().pengguna = { id: 7, username: 'contoh', nama: 'Contoh', peran, wajib_ganti_password: false, alasan_ganti_password: null }
  jalur = ref([])
  w = mount(AlarmProvider, {
    global: {
      plugins: [pinia, [VueQueryPlugin, { queryClient: new QueryClient() }]],
      provide: opsi.tanpaJalur ? {} : { [KUNCI_NOTIFIKASI_ALARM as symbol]: jalur },
      stubs: { RouterLink: RouterLinkStub, CriticalModal: true },
    },
    attachTo: document.body,
  })
  await flushPromises()
  return w
}
const ringkas = () => jalur.value.map((b) => ({ ringkas: b.ringkas, kalimat: b.kalimat, nada: b.nada, ke: b.ke, aksi: !!b.aksi }))

describe('admin / dokter PK (pantau)', () => {
  it('eskalasi dan kasus baru: dua chip ke Nilai kritis, kalimat sama dengan banner lama', async () => {
    polling.kasus.value = [kasus(1, 'escalated'), kasus(2, 'new'), kasus(3, 'new'), kasus(4, 'new')]
    await pasang('ADMIN')
    expect(ringkas()).toEqual([
      { ringkas: 'Eskalasi nilai kritis (1)', kalimat: '1 eskalasi nilai kritis: belum ada validasi dokter PK', nada: 'kritis',
        ke: { name: 'nilai-kritis' }, aksi: false },
      { ringkas: 'Nilai kritis baru (3)', kalimat: '3 nilai kritis baru belum ditangani analis', nada: 'kritis',
        ke: { name: 'nilai-kritis' }, aksi: false },
    ])
    // Tidak ada banner sendiri lagi: semuanya lewat jalur AppLayout.
    expect(w!.find('.pantau').exists()).toBe(false)
  })

  it('pemantauan terputus: chip informasi tanpa tautan', async () => {
    polling.galat.value = 'Network Error'
    await pasang('ADMIN')
    expect(ringkas()).toEqual([{ ringkas: 'Pemantauan kritis terputus', nada: 'kritis', ke: undefined, aksi: false,
      kalimat: 'Pemantauan nilai kritis terputus (Network Error). Nilai kritis baru tidak akan muncul sampai sambungan pulih.' }])
  })

  it('tanpa kasus terbuka: tidak ada chip', async () => {
    polling.kasus.value = [kasus(5, 'done')]
    await pasang('ADMIN')
    expect(jalur.value).toEqual([])
  })
})

describe('analis (alarm)', () => {
  it('laporan yang diperkecil: chip tombol "lanjutkan" yang membuka modal lagi', async () => {
    polling.kasus.value = [kasus(6, 'handled')]
    await pasang('ANALIS')
    const ingatan = useAlarmKritis()
    ingatan.mulaiLapor(6)
    ingatan.diperkecil = true
    await flushPromises()
    const lanjut = jalur.value.find((b) => b.kunci === 'kritis-tertunda')!
    expect({ ringkas: lanjut.ringkas, kalimat: lanjut.kalimat, nada: lanjut.nada })
      .toEqual({ ringkas: 'Laporan kritis belum disimpan (1)', kalimat: '1 laporan nilai kritis belum disimpan. Lanjutkan', nada: 'kritis' })
    lanjut.aksi!()
    expect(ingatan.diperkecil).toBe(false)
  })

  it('suara belum aktif: banner besar dulu; setelah "Nanti" menjadi chip tombol "aktifkan" di jalur', async () => {
    const wr = await pasang('ANALIS')
    expect(wr.find('.banner').text()).toContain('Aktifkan suara alarm nilai kritis')
    expect(jalur.value).toEqual([])
    await wr.findAll('.banner button').find((b) => b.text() === 'Nanti')!.trigger('click')
    expect(wr.find('.banner').exists()).toBe(false)
    expect(ringkas()).toEqual([{ ringkas: 'Suara alarm belum aktif', kalimat: 'Suara alarm nilai kritis belum aktif. Aktifkan', nada: 'waspada',
      ke: undefined, aksi: true }])
    jalur.value[0]!.aksi!()
    expect(suara.aktifkan).toHaveBeenCalledOnce()
    suara.aktif.value = true
    await flushPromises()
    expect(jalur.value).toEqual([])
  })
})

describe('tanpa AppLayout (tidak ada jalur dari induk)', () => {
  it('menampilkan jalurnya sendiri supaya peringatan tidak hilang', async () => {
    polling.kasus.value = [kasus(7, 'new')]
    const wr = await pasang('ADMIN', { tanpaJalur: true })
    expect(wr.find('.eskalasi').text()).toContain('1 nilai kritis baru belum ditangani analis')
  })
})
