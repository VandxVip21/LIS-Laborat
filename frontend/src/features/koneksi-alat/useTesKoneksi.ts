import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { GalatApi } from '@/api/client'
import {
  instrumentApi, pantauTes, STAGE_AKHIR, type ConnectionTest, type PantauTes,
} from '@/api/instruments'

export const PESAN_TES_LAIN = 'Tes lain sedang berjalan untuk alat ini. Tunggu sampai selesai.'

/** Galat yang bukan hasil tes: tes lain berjalan (409), atau server LIS tidak bisa dihubungi / menolak. */
export type GalatTes = { kode: 'tes_lain' | 'lain'; pesan: string }

/**
 * Satu tes koneksi untuk pop-up "Menghubungkan": mulai, ikuti tahapnya, batalkan.
 *
 * Polling berhenti dengan sendirinya di tahap akhir (done, ready, failed, cancelled), saat `hentikan()` dipanggil,
 * dan saat scope Vue pemakainya berakhir (pop-up ditutup / komponen dilepas), jadi tidak ada timer yang tertinggal.
 */
export function useTesKoneksi({ intervalMs = 1000 }: { intervalMs?: number } = {}) {
  const tes = shallowRef<ConnectionTest | null>(null)
  const galat = ref<GalatTes | null>(null)
  /** Pesan bila DELETE (Batalkan) gagal. Tes tetap dipantau. */
  const galatBatal = ref<string | null>(null)
  const memulai = ref(false)
  const membatalkan = ref(false)
  let alatId: number | null = null
  let pantau: PantauTes | null = null
  /** Naik setiap mulai/batal/tutup: jawaban lama yang datang terlambat diabaikan. */
  let generasi = 0

  const selesai = computed(() => !!tes.value && STAGE_AKHIR.includes(tes.value.stage))
  /** Masih menunggu hasil. Galat saat memulai atau saat polling menghentikan pemantauan, jadi tidak lagi "berjalan". */
  const berjalan = computed(() => memulai.value || (!!tes.value && !selesai.value && !galat.value))

  function hentikan() {
    generasi += 1
    pantau?.berhenti()
    pantau = null
    memulai.value = false
  }

  function ikuti(id: number, testId: string, g: number) {
    pantau = pantauTes(id, testId,
      (t) => { if (g === generasi) tes.value = t },
      (e) => { if (g === generasi) galat.value = { kode: 'lain', pesan: pesanGalat(e) } },
      { intervalMs })
  }

  async function mulai(id: number) {
    hentikan()
    const g = generasi
    alatId = id
    tes.value = null
    galat.value = null
    galatBatal.value = null
    memulai.value = true
    try {
      const s = await instrumentApi.startTest(id)
      if (g !== generasi) {
        // Pop-up ditutup sebelum POST dijawab: tes yang terlanjur dibuat dibatalkan, tidak dibiarkan berjalan.
        void instrumentApi.cancelTest(id, s.test_id).catch(() => {})
        return
      }
      // Keadaan awal sementara sampai jawaban polling pertama tiba.
      tes.value = {
        test_id: s.test_id, stage: 'connecting', started_at: new Date().toISOString(), timeout_seconds: s.timeout_seconds,
        latency_ms: null, connected_at: null, error_code: null, error_message: null, log: [],
      }
      memulai.value = false
      ikuti(id, s.test_id, g)
    } catch (e) {
      if (g !== generasi) return
      memulai.value = false
      if (e instanceof GalatApi && e.status === 503 && e.kode === 'LAYANAN_MATI') {
        // Layanan interfacing mati: ditampilkan sebagai hasil gagal dengan kodenya sendiri.
        tes.value = {
          test_id: '', stage: 'failed', started_at: new Date().toISOString(), timeout_seconds: 0, latency_ms: null,
          connected_at: null, error_code: 'service_not_running', error_message: e.message, log: [],
        }
      } else if (e instanceof GalatApi && e.status === 409) {
        galat.value = { kode: 'tes_lain', pesan: PESAN_TES_LAIN }
      } else {
        galat.value = { kode: 'lain', pesan: pesanGalat(e) }
      }
    }
  }

  /**
   * Batalkan: kirim DELETE; bila berhasil, polling berhenti dan keadaan terakhir (tahap `cancelled`) diambil.
   * Bila DELETE gagal, `galatBatal` diisi dan tes TETAP dipantau (tes masih berjalan di server).
   * Mengembalikan true bila tes sudah tidak berjalan lagi (dibatalkan, atau ternyata sudah selesai).
   */
  async function batalkan(): Promise<boolean> {
    const t = tes.value
    const id = alatId
    if (!t || id === null || !t.test_id || STAGE_AKHIR.includes(t.stage)) return true
    if (membatalkan.value) return false
    membatalkan.value = true
    galatBatal.value = null
    try {
      await instrumentApi.cancelTest(id, t.test_id)
    } catch (e) {
      galatBatal.value = `Tes belum bisa dibatalkan: ${pesanGalat(e)} Tes masih berjalan.`
      membatalkan.value = false
      return false
    }
    hentikan()
    const g = generasi
    tes.value = { ...(tes.value ?? t), stage: 'cancelled' }
    try {
      const akhir = await instrumentApi.getTest(id, t.test_id)
      if (g === generasi) tes.value = akhir
    } catch {
      // Keadaan "cancelled" sementara sudah cukup; DELETE sendiri sudah berhasil.
    } finally {
      membatalkan.value = false
    }
    return true
  }

  onScopeDispose(hentikan)

  return { tes, galat, galatBatal, memulai, membatalkan, berjalan, selesai, mulai, batalkan, hentikan }
}

function pesanGalat(e: unknown): string {
  if (e instanceof GalatApi) return e.message
  return 'Server LIS tidak dapat dihubungi. Periksa jaringan lalu coba lagi.'
}
