import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

export const BATAS_IDLE_MS = 10 * 60_000
export const PERINGATAN_IDLE_MS = 60_000
const AKTIVITAS = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const

/**
 * Keluar otomatis setelah `batasMs` tanpa aktivitas (ketuk, ketik, gulir), dengan peringatan `peringatanMs`
 * sebelumnya. Hanya berjalan selama `aktif` bernilai true (mis. setelah OTP benar). Gerakan mouse tidak dihitung
 * sebagai aktivitas, supaya HP yang tergeletak dengan layar menyala tetap keluar.
 */
export function useIdleLogout(o: { aktif: Ref<boolean>; onKeluar: () => void; batasMs?: number; peringatanMs?: number }) {
  const batas = o.batasMs ?? BATAS_IDLE_MS
  const awal = o.peringatanMs ?? PERINGATAN_IDLE_MS
  const peringatan = ref(false)
  const sisaDetik = ref(Math.round(awal / 1000))
  let terakhir = Date.now()
  let detak: ReturnType<typeof setInterval> | null = null

  const catat = () => { terakhir = Date.now(); if (peringatan.value) periksa() }

  function periksa() {
    const sisa = batas - (Date.now() - terakhir)
    if (sisa <= 0) {
      berhenti()
      peringatan.value = false
      o.onKeluar()
      return
    }
    peringatan.value = sisa <= awal
    sisaDetik.value = Math.ceil(sisa / 1000)
  }

  function mulai() {
    berhenti()
    terakhir = Date.now()
    peringatan.value = false
    for (const e of AKTIVITAS) window.addEventListener(e, catat, { passive: true })
    detak = setInterval(periksa, 1000)
  }
  function berhenti() {
    if (detak) clearInterval(detak)
    detak = null
    for (const e of AKTIVITAS) window.removeEventListener(e, catat)
  }

  watch(o.aktif, (a) => (a ? mulai() : (berhenti(), (peringatan.value = false))), { immediate: true })
  onBeforeUnmount(berhenti)

  return { peringatan, sisaDetik, tetapMasuk: catat }
}
