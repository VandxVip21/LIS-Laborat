<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { get } from '@/api/client'

/** Kertas A4 berkop rumah sakit untuk dokumen inventory (berita acara, rekap suhu, laporan). */
defineProps<{ judul: string; siap: boolean; galat?: string; lanskap?: boolean }>()
const kop = ref<Record<string, string>>({})
onMounted(async () => { try { kop.value = await get('/pengaturan') } catch { /* kop opsional */ } })
const cetak = () => window.print()
</script>

<template>
  <div class="layar">
    <div class="alat" :class="{ lanskap }">
      <button type="button" class="tombol" :disabled="!siap" @click="cetak">Cetak</button>
      <span class="redup">Pilih printer, atau "Simpan sebagai PDF" untuk arsip.</span>
    </div>
    <p v-if="galat" class="galat">{{ galat }}</p>
    <article v-else class="kertas" :class="{ lanskap }">
      <header class="kop">
        <img v-if="kop.rs_logo" :src="kop.rs_logo" alt="" class="logo" />
        <div>
          <p class="rs">{{ kop.rs_nama }}</p>
          <p v-if="kop.rs_alamat">{{ kop.rs_alamat }}</p>
          <p v-if="kop.rs_telepon">Telepon {{ kop.rs_telepon }}</p>
        </div>
      </header>
      <h1>{{ judul }}</h1>
      <slot :kop="kop" />
    </article>
  </div>
</template>

<style>
@media print { html, body { background: #fff !important; } }
</style>

<style scoped>
.layar { background: #e9eceb; min-height: 100vh; padding: 1rem 0 2rem; }
.alat { width: 210mm; margin: 0 auto 0.8rem; display: flex; gap: 1rem; align-items: center; font-family: var(--sans); }
.alat.lanskap { width: 297mm; }
.tombol { font: inherit; font-weight: 700; padding: 0.45rem 1.4rem; border: 0; border-radius: 4px; background: var(--steel); color: #fff; cursor: pointer; }
.tombol:disabled { opacity: 0.5; cursor: default; }
.galat { width: 210mm; margin: 0 auto; color: var(--critical); }
.kertas { width: 210mm; min-height: 297mm; margin: 0 auto; background: #fff; padding: 15mm; box-sizing: border-box; color: #000;
  font-family: Lato, Arial, sans-serif; font-size: 10pt; line-height: 1.35; }
.kertas.lanskap { width: 297mm; min-height: 210mm; }
.kop { display: flex; gap: 5mm; align-items: center; border-bottom: 1.5pt solid #000; padding-bottom: 3mm; }
.kop p { margin: 0; }
.logo { height: 16mm; }
.rs { font-size: 14pt; font-weight: 900; }
h1 { font-size: 12.5pt; text-align: center; margin: 5mm 0 4mm; }
.kertas :deep(table.dok) { width: 100%; border-collapse: collapse; }
.kertas :deep(table.dok th) { text-align: left; border-top: 1pt solid #000; border-bottom: 1pt solid #000; padding: 1.2mm 1.4mm; font-weight: 700; }
.kertas :deep(table.dok td) { padding: 1mm 1.4mm; border-bottom: 0.4pt solid #bbb; vertical-align: top; }
.kertas :deep(table.dok tr) { break-inside: avoid; page-break-inside: avoid; }
.kertas :deep(.angka) { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.kertas :deep(.ttd) { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8mm; margin-top: 10mm; break-inside: avoid; page-break-inside: avoid; }
.kertas :deep(.ttd > div) { width: 55mm; text-align: center; }
.kertas :deep(.ttd p) { margin: 0; }
.kertas :deep(.ttd .nama) { margin-top: 18mm; font-weight: 700; border-top: 0.6pt solid #000; padding-top: 1mm; }
.kertas :deep(.kecil) { font-size: 8.5pt; color: #333; }
@media print {
  .layar { background: none; padding: 0; min-height: 0; }
  .alat { display: none; }
  .kertas, .kertas.lanskap { width: auto; min-height: 0; padding: 0; margin: 0; }
}
</style>
