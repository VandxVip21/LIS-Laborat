<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import JsBarcode from 'jsbarcode'
import { get } from '@/api/client'
import type { Vial } from '@/api/inventory'
import { tanggal } from '@/lib/format'

/** Label vial/botol yang dibuka: tanggal buka dan batas pakai setelah dibuka (akreditasi). */
const props = defineProps<{ id: string }>()
const route = useRoute()
const v = ref<Vial | null>(null)
const ukuran = ref({ w: 50, h: 25 })
const galat = ref('')
const svg = ref<SVGSVGElement | null>(null)

onMounted(async () => {
  try {
    const [vial, p] = await Promise.all([get<Vial>(`/inventory/buka/${props.id}`), get<Record<string, string>>('/pengaturan')])
    v.value = vial
    ukuran.value = { w: Number(p.label_lebar_mm) || 50, h: Number(p.label_tinggi_mm) || 25 }
    const gaya = document.createElement('style')
    gaya.textContent = `@page { size: ${ukuran.value.w}mm ${ukuran.value.h}mm; margin: 0 }`
    document.head.appendChild(gaya)
    await nextTick()
    if (svg.value) JsBarcode(svg.value, vial.batch_kode, { format: 'CODE128', height: 18, width: 1.2, margin: 0, displayValue: false })
    if (route.query.cetak !== '0') setTimeout(() => window.print(), 200)
  } catch (e) {
    galat.value = (e as Error).message
  }
})
</script>

<template>
  <p v-if="galat" class="galat">{{ galat }}</p>
  <div v-else-if="v" class="lembar">
    <p class="petunjuk">Pratinjau label vial dibuka ({{ ukuran.w }} × {{ ukuran.h }} mm). Dialog cetak terbuka otomatis.</p>
    <section class="label" :style="{ width: `${ukuran.w}mm`, height: `${ukuran.h}mm` }">
      <strong class="nama">{{ v.barang }}</strong>
      <div class="baris"><span>Lot {{ v.no_lot }}</span><span>Dibuka {{ tanggal(v.tgl_buka) }}</span></div>
      <div class="batas">Pakai s.d. {{ tanggal(v.tgl_kadaluarsa_buka) }}</div>
      <div class="baris"><svg ref="svg" class="bc" /><span>{{ v.dibuka_oleh }}</span></div>
    </section>
  </div>
</template>

<style scoped>
.lembar { padding: 1rem; background: #e9eceb; min-height: 100vh; }
.petunjuk { font-family: var(--sans); color: var(--ink-2); margin: 0 0 0.8rem; }
.galat { color: var(--critical); padding: 1rem; }
.label { background: #fff; padding: 1.2mm 1.8mm; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;
  font-family: Arial, sans-serif; color: #000; box-sizing: border-box; }
.nama { font-size: 7.5pt; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.baris { display: flex; justify-content: space-between; align-items: center; gap: 1mm; font-size: 6.5pt; line-height: 1.1; white-space: nowrap; }
.batas { font-size: 10pt; font-weight: 900; border: 0.6pt solid #000; text-align: center; padding: 0.3mm 0; }
.bc { height: 5mm; width: 26mm; }
@media print {
  .lembar { padding: 0; background: none; min-height: 0; }
  .petunjuk { display: none; }
}
</style>
