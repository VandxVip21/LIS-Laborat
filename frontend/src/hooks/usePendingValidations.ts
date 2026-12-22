import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { labValidationApi } from '@/api/validation'
import type { PendingValidation, WaLog } from '@/api/types'
import { INTERVAL_POLLING_MS } from './usePollingCases'

export const KUNCI_PERMINTAAN_VALIDASI = ['validation-requests', 'pending'] as const
export const kunciLogWa = (id: number) => ['validation-requests', id, 'wa-logs'] as const

/**
 * Permintaan validasi dokter beserta status WhatsApp-nya, diperbarui tiap 15 detik.
 * Untuk beralih ke SSE/WebSocket: setiap pesan masuk panggil
 * `queryClient.setQueryData(KUNCI_PERMINTAAN_VALIDASI, daftarBaru)` (dan invalidasi `kunciLogWa(id)` untuk baris
 * yang berubah), lalu matikan `refetchInterval`. Komponen tidak perlu diubah.
 */
export function usePendingValidations(aktif: MaybeRefOrGetter<boolean> = true) {
  const queryClient = useQueryClient()
  const q = useQuery({
    queryKey: KUNCI_PERMINTAAN_VALIDASI,
    queryFn: () => labValidationApi.listPending(true),
    enabled: computed(() => toValue(aktif)),
    refetchInterval: INTERVAL_POLLING_MS,
    retry: 1,
  })
  return {
    data: computed<PendingValidation[]>(() => q.data.value ?? []),
    galat: computed(() => (q.error.value ? (q.error.value as Error).message : '')),
    memuat: q.isPending,
    segarkan: () => queryClient.invalidateQueries({ queryKey: KUNCI_PERMINTAAN_VALIDASI }),
  }
}

/** Riwayat pengiriman satu permintaan; hanya dimuat (dan diperbarui) selama drawer terbuka. */
export function useWaLogs(id: MaybeRefOrGetter<number | null>) {
  const q = useQuery({
    queryKey: computed(() => kunciLogWa(toValue(id) ?? 0)),
    queryFn: () => labValidationApi.waLogs(toValue(id)!),
    enabled: computed(() => toValue(id) !== null),
    refetchInterval: INTERVAL_POLLING_MS,
    retry: 1,
  })
  return {
    data: computed<WaLog[]>(() => q.data.value ?? []),
    galat: computed(() => (q.error.value ? (q.error.value as Error).message : '')),
    memuat: computed(() => q.isPending.value && toValue(id) !== null),
  }
}
