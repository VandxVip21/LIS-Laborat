<script setup lang="ts">
import { computed } from 'vue'

/** Grafik Levey-Jennings: skor-z hasil QC dari lama ke baru, garis ±1/2/3 SD. */
interface Titik { id: number; z: number; nilai: string; status: string; aturan: string | null; waktu: string }
const props = defineProps<{ titik: Titik[]; satuan?: string | null }>()

const L = 640, T = 240, KIRI = 44, KANAN = 12, ATAS = 12, BAWAH = 24
const lebarPlot = L - KIRI - KANAN, tinggiPlot = T - ATAS - BAWAH
const y = (z: number) => ATAS + ((4 - Math.max(-4, Math.min(4, z))) / 8) * tinggiPlot
const x = (i: number) => KIRI + (props.titik.length <= 1 ? lebarPlot / 2 : (i / (props.titik.length - 1)) * lebarPlot)
const garis = computed(() => props.titik.map((t, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(t.z).toFixed(1)}`).join(' '))
/**
 * Letak label aturan Westgard (garis dasar teks): di atas titik bila z ≥ 0, di bawahnya bila z < 0. Titik di luar
 * ±4 SD ditaruh di tepi plot, jadi label dibalik ke sisi lain bila akan keluar dari atas grafik atau menimpa tanggal
 * sumbu-x (T-07 audit tata letak).
 */
const TINGGI_HURUF = 11
const yLabel = (z: number) => {
  const atas = y(z) - 10, bawah = y(z) + 18
  if (z >= 0) return atas < TINGGI_HURUF ? bawah : atas
  return bawah > T - BAWAH ? atas : bawah
}
const ACUAN = [
  { z: 3, label: '+3SD', kelas: 'sd3' }, { z: 2, label: '+2SD', kelas: 'sd2' }, { z: 1, label: '+1SD', kelas: 'sd1' },
  { z: 0, label: 'Mean', kelas: 'mean' },
  { z: -1, label: '−1SD', kelas: 'sd1' }, { z: -2, label: '−2SD', kelas: 'sd2' }, { z: -3, label: '−3SD', kelas: 'sd3' },
]
const fmt = (w: string) => new Date(w).toLocaleString('id-ID', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <figure class="lj">
    <svg :viewBox="`0 0 ${L} ${T}`" role="img" :aria-label="`Grafik Levey-Jennings, ${titik.length} hasil QC`">
      <g v-for="a in ACUAN" :key="a.z">
        <line :x1="KIRI" :x2="L - KANAN" :y1="y(a.z)" :y2="y(a.z)" :class="['acuan', a.kelas]" />
        <text :x="KIRI - 6" :y="y(a.z) + 4" text-anchor="end" class="label-sumbu">{{ a.label }}</text>
      </g>
      <path v-if="titik.length > 1" :d="garis" class="seri" />
      <g v-for="(t, i) in titik" :key="t.id">
        <circle :cx="x(i)" :cy="y(t.z)" r="5" :class="['titik', t.status]">
          <title>{{ fmt(t.waktu) }}: {{ t.nilai }}{{ satuan ? ' ' + satuan : '' }} (z {{ t.z.toFixed(2) }}){{ t.aturan ? ', ' + t.aturan : '' }}</title>
        </circle>
        <text v-if="t.aturan" :x="x(i)" :y="yLabel(t.z)" text-anchor="middle" class="label-aturan">{{ t.aturan }}</text>
      </g>
      <text v-if="titik.length" :x="KIRI" :y="T - 6" class="label-sumbu">{{ fmt(titik[0].waktu) }}</text>
      <text v-if="titik.length > 1" :x="L - KANAN" :y="T - 6" text-anchor="end" class="label-sumbu">{{ fmt(titik[titik.length - 1].waktu) }}</text>
    </svg>
  </figure>
</template>

<style scoped>
.lj { margin: 0; }
svg { width: 100%; height: auto; display: block; }
.acuan { stroke: var(--rule); stroke-width: 1; }
.acuan.mean { stroke: var(--ink-3); }
.acuan.sd1 { stroke-dasharray: 2 4; }
.acuan.sd2 { stroke: var(--warning); stroke-dasharray: 6 4; }
.acuan.sd3 { stroke: var(--critical); stroke-dasharray: 6 4; }
.label-sumbu { font-size: 11px; fill: var(--ink-2); }
.seri { fill: none; stroke: var(--steel); stroke-width: 2; }
.titik { fill: var(--steel); stroke: var(--surface); stroke-width: 2; }
.titik.PERINGATAN { fill: var(--warning); }
.titik.DITOLAK { fill: var(--critical); }
.label-aturan { font-size: 11px; font-weight: 700; fill: var(--ink); }
</style>
