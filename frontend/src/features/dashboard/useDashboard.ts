import { computed, type Ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { dashboardApi } from '@/api/dashboard'
import type { Peran } from '@/api/tipe'
import { FITUR_KRITIS_WA } from '@/features/critical/flag'
import { KUNCI_STATUS_ALAT } from '@/features/koneksi-alat/useStatusAlat'
import { itemPerluTindakan } from './logika'

export const INTERVAL_DASHBOARD_MS = 60_000

/**
 * Data halaman Dashboard lewat vue-query: dimuat ulang tiap 60 detik, BERHENTI saat tab tersembunyi
 * (`refetchIntervalInBackground: false`), dan langsung dimuat ulang saat tab kembali terlihat
 * (`refetchOnWindowFocus`, data dianggap basi setelah 5 detik).
 *
 * Tiap bagian punya query sendiri, jadi galat satu endpoint tidak mengosongkan bagian lain. Pembaruan di latar
 * tidak mengosongkan data: vue-query mempertahankan data lama sampai data baru datang.
 */
export function useDashboard(aktif: Ref<boolean>, peran: Ref<Peran>) {
  const umum = {
    enabled: aktif,
    refetchInterval: INTERVAL_DASHBOARD_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: 1,
    retryDelay: 2_000,
  } as const
  const laporan = useQuery({ queryKey: ['dashboard', 'laporan'], queryFn: () => dashboardApi.laporan(true), ...umum })
  const qc = useQuery({ queryKey: ['dashboard', 'qc-material'], queryFn: () => dashboardApi.qcMaterial(true), ...umum })
  // Kunci sama dengan halaman Alat lab dan lencana menu (AppLayout): satu permintaan /alat/status untuk ketiganya.
  const alat = useQuery({ queryKey: KUNCI_STATUS_ALAT, queryFn: () => dashboardApi.alatStatus(true), ...umum })

  const item = computed(() => {
    const l = laporan.data.value
    if (!l) return []
    return itemPerluTindakan({
      laporan: l, alat: alat.data.value ?? null, qc: qc.data.value ?? null, peran: peran.value, kritisWa: FITUR_KRITIS_WA,
    })
  })

  /** Waktu terakhir /laporan/dashboard berhasil dimuat (bukan jam sekarang); null bila belum pernah. */
  const terakhir = computed(() => (laporan.dataUpdatedAt.value ? new Date(laporan.dataUpdatedAt.value) : null))

  return { laporan, qc, alat, item, terakhir }
}
