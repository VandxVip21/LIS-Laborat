<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ status: string }>()
const TAHAP = [
  ['ORDER', 'Order'], ['SAMPLING', 'Sampling'], ['DITERIMA', 'Diterima lab'], ['PROSES', 'Diproses'],
  ['VERIFIKASI', 'Terverifikasi'], ['SELESAI', 'Selesai'],
] as const
const posisi = computed(() => TAHAP.findIndex(([k]) => k === props.status))
</script>

<template>
  <p v-if="status === 'BATAL'" class="batal">Order dibatalkan</p>
  <ol v-else class="jejak" :aria-label="`Status order: ${TAHAP[posisi]?.[1]}`">
    <li v-for="([k, label], i) in TAHAP" :key="k" :class="{ lewat: i < posisi, kini: i === posisi }">
      <span class="garis" /><span class="label">{{ label }}</span>
    </li>
  </ol>
</template>

<style scoped>
.jejak { list-style: none; display: grid; grid-template-columns: repeat(6, 1fr); gap: 3px; padding: 0; margin: 0; }
.garis { display: block; height: 6px; border-radius: 2px; background: var(--rule); }
.label { display: block; font-size: 0.78rem; color: var(--ink-3); margin-top: 0.3rem; }
.lewat .garis { background: #8fb3cc; }
.kini .garis { background: var(--steel); }
.kini .label { color: var(--ink); font-weight: 700; }
.batal { margin: 0; color: var(--critical); font-weight: 700; }
</style>
