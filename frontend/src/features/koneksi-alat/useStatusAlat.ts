import { computed, type InjectionKey } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { dariStatusAlat, instrumentApi, type Instrument, type StatusAlatBaru } from '@/api/instruments'

export const KUNCI_STATUS_ALAT = ['alat', 'status'] as const
export const INTERVAL_STATUS_MS = 15_000

/**
 * Satu sumber `GET /alat/status` untuk halaman Alat lab: banner "Layanan interfacing tidak berjalan", pilihan
 * saringan pesan, dan daftar Koneksi alat. Dibuat SEKALI di AlatView lalu dibagikan lewat provide/inject, supaya
 * hanya ada satu timer polling dan satu permintaan per 15 detik.
 *
 * Kategori dan profil hanya untuk teks jenis pemeriksaan: dimuat sekali (jarang berubah), dan bila gagal daftar
 * tetap tampil tanpa teks itu.
 */
export function useStatusAlat() {
  const queryClient = useQueryClient()
  const qStatus = useQuery({
    queryKey: KUNCI_STATUS_ALAT,
    queryFn: () => instrumentApi.status(true),
    refetchInterval: INTERVAL_STATUS_MS,
    retry: 1,
  })
  const qKategori = useQuery({ queryKey: ['master', 'kategori'], queryFn: () => instrumentApi.kategori(true), staleTime: 600_000, retry: false })
  const qProfil = useQuery({ queryKey: ['alat', 'profil'], queryFn: () => instrumentApi.profil(true), staleTime: 600_000, retry: false })

  const baris = computed<StatusAlatBaru[]>(() => qStatus.data.value ?? [])
  const kategori = computed(() => qKategori.data.value ?? [])
  const profil = computed(() => qProfil.data.value ?? [])
  const daftar = computed<Instrument[]>(() => baris.value.map((a) => dariStatusAlat(a, kategori.value, profil.value)))

  return {
    baris,
    daftar,
    kategori,
    profil,
    galat: computed(() => (qStatus.error.value ? (qStatus.error.value as Error).message : '')),
    memuat: qStatus.isPending,
    /** Muat ulang sekarang (setelah simpan, tes koneksi, atau proses ulang pesan). */
    segarkan: () => queryClient.invalidateQueries({ queryKey: KUNCI_STATUS_ALAT }),
  }
}

export type SumberStatusAlat = ReturnType<typeof useStatusAlat>
export const SUMBER_STATUS_ALAT: InjectionKey<SumberStatusAlat> = Symbol('sumber-status-alat')
