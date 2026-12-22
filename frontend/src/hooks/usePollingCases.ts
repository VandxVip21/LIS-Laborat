import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { criticalApi } from '@/api/critical'
import type { CriticalCase } from '@/api/types'

/** Tiap 15 detik. Nilai kritis harus sampai ke layar lab secepat mungkin. */
export const INTERVAL_POLLING_MS = 15_000
export const KUNCI_KASUS_KRITIS = ['critical-cases', 'today'] as const

/**
 * Sumber data kasus nilai kritis hari ini. Komponen hanya bergantung pada `data` dan `segarkan`, jadi
 * mengganti polling dengan SSE/WebSocket cukup di sini: buka koneksi, lalu setiap pesan masuk panggil
 * `queryClient.setQueryData(KUNCI_KASUS_KRITIS, kasusBaru)` dan matikan `refetchInterval`.
 */
export function usePollingCases(aktif: MaybeRefOrGetter<boolean> = true) {
  const queryClient = useQueryClient()
  const q = useQuery({
    queryKey: KUNCI_KASUS_KRITIS,
    queryFn: () => criticalApi.listToday(true),
    enabled: computed(() => toValue(aktif)),
    refetchInterval: INTERVAL_POLLING_MS,
    // Tetap polling saat tab di belakang: alarm harus tetap berbunyi walau petugas membuka aplikasi lain.
    refetchIntervalInBackground: true,
    retry: 1,
  })
  return {
    data: computed<CriticalCase[]>(() => q.data.value ?? []),
    galat: computed(() => (q.error.value ? (q.error.value as Error).message : '')),
    memuat: q.isPending,
    segarkan: () => queryClient.invalidateQueries({ queryKey: KUNCI_KASUS_KRITIS }),
  }
}
