import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * Ingatan alarm nilai kritis di layar ini, hanya di memori (hilang saat halaman dimuat ulang, dan itu disengaja:
 * setelah muat ulang semua eskalasi yang belum selesai berbunyi lagi).
 * - dikenali: kunci eskalasi yang sudah ditanggapi petugas di layar ini.
 * - sedangSaya: kasus yang ditangani petugas di layar ini dan laporannya belum disimpan.
 * - diperkecil: modal diperkecil sementara (hanya boleh bila tidak ada alarm yang berbunyi).
 */
export const useAlarmKritis = defineStore('alarmKritis', () => {
  const dikenali = ref(new Set<string>())
  const sedangSaya = ref(new Set<number>())
  const diperkecil = ref(false)

  function kenali(kunci: string) { dikenali.value = new Set(dikenali.value).add(kunci) }
  function mulaiLapor(id: number) { sedangSaya.value = new Set(sedangSaya.value).add(id); diperkecil.value = false }
  function selesaiLapor(id: number) {
    const s = new Set(sedangSaya.value)
    s.delete(id)
    sedangSaya.value = s
  }
  function reset() { dikenali.value = new Set(); sedangSaya.value = new Set(); diperkecil.value = false }

  return { dikenali, sedangSaya, diperkecil, kenali, mulaiLapor, selesaiLapor, reset }
})
