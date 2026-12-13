<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import JsBarcode from 'jsbarcode'
import { get } from '@/api/client'
import type { Batch } from '@/api/inventory'
import { tanggal } from '@/lib/format'

/** Label tempel kemasan: kode batch untuk di-scan saat buka vial, pindah, atau opname. */
const props = defineProps<{ kode: string }>()
const route = useRoute()
const b = ref<Batch | null>(null)
const ukuran = ref({ w: 50, h: 25 })
const galat = ref('')
const svg = ref<SVGSVGElement | null>(null)

onMounted(async () => {
  try {
    const [batch, p] = await Promise.all([get<Batch>(`/inventory/batch/${encodeURIComponent(props.kode)}`), get<Record<string, string>>('/pengaturan')])
    b.value = batch
    ukuran.value = { w: Number(p.label_lebar_mm) || 50, h: Number(p.label_tinggi_mm) || 25 }
    const gaya = document.createElement('style')
    gaya.textContent = `@page { size: ${ukuran.value.w}mm ${ukuran.value.h}mm; margin: 0 }`
    document.head.appendChild(gaya)
    await nextTick()
    if (svg.value) JsBarcode(svg.value, batch.kode, { format: 'CODE128', height: 30, width: 1.4, margin: 0, fontSize: 11, textMargin: 1 })
    if (route.query.cetak !== '0') setTimeout(() => window.print(), 200)
  } catch (e) {
    galat.value = (e as Error).message
  }
})
</script>

<template>
  <p v-if="galat" class="galat">{{ galat }}</p>
  <div v-else-if="b" class="lembar">
    <p class="petunjuk">Pratinjau label batch ({{ ukuran.w }} × {{ ukuran.h }} mm). Dialog cetak terbuka otomatis.</p>
    <section class="label" :style="{ width: `${ukuran.w}mm`, height: `${ukuran.h}mm` }">
      <strong class="nama">{{ b.barang }}</strong>
      <svg ref="svg" class="bc" />
      <div class="bawah"><span>Lot {{ b.no_lot }}</span><span>ED {{ b.tgl_expired ? tanggal(b.tgl_expired) : '-' }}</span><span>Tr {{ tanggal(b.tgl_terima) }}</span></div>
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
.bc { width: 100%; height: 12mm; }
.bawah { display: flex; justify-content: space-between; gap: 1mm; font-size: 6.5pt; line-height: 1.1; white-space: nowrap; }
@media print {
  .lembar { padding: 0; background: none; min-height: 0; }
  .petunjuk { display: none; }
}
</style>
