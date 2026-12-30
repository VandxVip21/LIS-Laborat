<script setup lang="ts">
import { computed, type Component } from 'vue'
import { CircleCheck, OctagonAlert, TriangleAlert } from 'lucide-vue-next'
import type { LaporanDashboard } from '@/api/dashboard'
import GalatBagian from './GalatBagian.vue'
import { kotakHariIni, type KotakHariIni } from './logika'

/** "Hari ini": order masuk, TAT median, QC lulus, nilai kritis. Tanda status selalu ikon + teks + warna. */
const props = defineProps<{ laporan: LaporanDashboard | null; status: 'memuat' | 'galat' | 'siap'; pesanGalat: string }>()
const emit = defineEmits<{ cobaLagi: [] }>()

const kotak = computed(() => (props.laporan ? kotakHariIni(props.laporan) : []))
const IKON: Partial<Record<KotakHariIni['nada'], Component>> = { baik: CircleCheck, peringatan: TriangleAlert, kritis: OctagonAlert }
</script>

<template>
  <section class="panel hari-ini" aria-labelledby="judul-hari-ini" :aria-busy="status === 'memuat' ? 'true' : 'false'">
    <h2 id="judul-hari-ini">Hari ini</h2>

    <template v-if="status === 'memuat'">
      <p class="sr">Memuat data.</p>
      <div class="kerangka-muat" aria-hidden="true"><span v-for="i in 4" :key="i" /></div>
    </template>

    <GalatBagian v-else-if="status === 'galat'" :pesan="pesanGalat" @coba-lagi="emit('cobaLagi')" />

    <ul v-else class="daftar-kotak">
      <li v-for="k in kotak" :key="k.kunci" class="kotak" :class="`nada-${k.nada}`" :data-kotak="k.kunci">
        <p class="label">{{ k.label }}</p>
        <p class="nilai">{{ k.nilai }}</p>
        <p v-for="(t, i) in k.keterangan" :key="t" class="ket">
          <component :is="IKON[k.nada]" v-if="i === 0 && IKON[k.nada]" class="ikon" :size="16" aria-hidden="true" />{{ t }}
        </p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.hari-ini { padding: 1rem 1.1rem 1.1rem; }
h2 { margin-bottom: 0.75rem; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; margin: 0; }

.daftar-kotak { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; }
.kotak { padding: 0.7rem 0.85rem; border: 1px solid var(--rule); border-left-width: 4px; border-radius: 6px; background: var(--surface); }
.kotak p { margin: 0; }
.label { font-weight: 700; color: var(--ink-2); }
.nilai { font-size: 1.5rem; font-weight: 900; line-height: 1.25; color: var(--ink); font-variant-numeric: tabular-nums; }
.ket { display: flex; align-items: center; gap: 0.3rem; color: var(--ink-2); font-size: 0.92rem; }
.ikon { flex: none; }
.nada-baik { border-left-color: var(--good); }
.nada-baik .ket:first-of-type { color: var(--good); }
.nada-peringatan { border-left-color: var(--warning); }
.nada-peringatan .ket:first-of-type { color: var(--warning-ink); }
.nada-kritis { border-left-color: var(--critical); }
.nada-kritis .ket:first-of-type { color: var(--critical); }

.kerangka-muat { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; }
.kerangka-muat span { display: block; height: 92px; border-radius: 6px; background: var(--rule-2); }
</style>
