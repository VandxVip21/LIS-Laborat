<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import JsBarcode from 'jsbarcode'
import { get } from '@/api/client'
import { tanggal } from '@/lib/format'

interface Label { barcode: string; no_lab: string; nama: string; no_rm: string; tgl_lahir: string; jk: string; tipe_nama: string; warna_tabung: string | null; cito: boolean }
const props = defineProps<{ id: string }>()
const route = useRoute()
const data = ref<{ label_lebar_mm: number; label_tinggi_mm: number; label: Label[] } | null>(null)
const galat = ref('')
const svg = ref<SVGSVGElement[]>([])

onMounted(async () => {
  try {
    data.value = await get(`/cetak/label/${props.id}`)
    const gaya = document.createElement('style')
    gaya.textContent = `@page { size: ${data.value!.label_lebar_mm}mm ${data.value!.label_tinggi_mm}mm; margin: 0 }`
    document.head.appendChild(gaya)
    await nextTick()
    svg.value.forEach((el, i) => JsBarcode(el, data.value!.label[i].barcode, { format: 'CODE128', height: 34, width: 1.4, margin: 0, fontSize: 11, textMargin: 1 }))
    if (route.query.cetak !== '0') setTimeout(() => window.print(), 200)
  } catch (e) {
    galat.value = (e as Error).message
  }
})
</script>

<template>
  <p v-if="galat" class="galat">{{ galat }}</p>
  <div v-else-if="data" class="lembar" :style="{ '--w': `${data.label_lebar_mm}mm`, '--h': `${data.label_tinggi_mm}mm` }">
    <p class="petunjuk">Pratinjau {{ data.label.length }} label ({{ data.label_lebar_mm }} × {{ data.label_tinggi_mm }} mm). Dialog cetak terbuka otomatis.</p>
    <section v-for="(l, i) in data.label" :key="l.barcode" class="label">
      <div class="atas"><strong class="nama">{{ l.nama }}</strong><span v-if="l.cito" class="cito">CITO</span></div>
      <svg :ref="(el) => { if (el) svg[i] = el as SVGSVGElement }" class="bc" />
      <div class="bawah"><span>{{ l.no_rm }}</span><span>{{ tanggal(l.tgl_lahir) }} {{ l.jk }}</span><span>{{ l.tipe_nama }}</span></div>
    </section>
  </div>
</template>

<style scoped>
.lembar { padding: 1rem; background: #e9eceb; min-height: 100vh; }
.petunjuk { font-family: var(--sans); color: var(--ink-2); margin: 0 0 0.8rem; }
.label { width: var(--w); height: var(--h); background: #fff; margin-bottom: 4mm; padding: 1.2mm 1.8mm; overflow: hidden;
  display: flex; flex-direction: column; justify-content: space-between; font-family: Arial, sans-serif; color: #000; }
.atas { display: flex; justify-content: space-between; gap: 1mm; font-size: 7.5pt; line-height: 1.1; }
.nama { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cito { font-size: 7.5pt; color: #000; border: 1px solid #000; padding: 0 0.6mm; }
.bc { width: 100%; height: 13mm; }
.bawah { display: flex; justify-content: space-between; gap: 1mm; font-size: 6.5pt; line-height: 1.1; white-space: nowrap; }
@media print {
  .lembar { padding: 0; background: none; min-height: 0; }
  .petunjuk { display: none; }
  .label { margin: 0; page-break-after: always; break-after: page; }
}
</style>
