<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { get } from '@/api/client'
import type { Laporan } from '@/api/inventory'
import { tanggalJam } from '@/lib/format'
import { kolomAngka, sel } from '@/views/inventory/laporan'
import KertasA4 from './KertasA4.vue'

const props = defineProps<{ jenis: string }>()
const route = useRoute()
const lap = ref<Laporan | null>(null)
const galat = ref('')
const dicetak = new Date().toISOString()
onMounted(async () => {
  const q = new URLSearchParams(route.query as Record<string, string>)
  try { lap.value = await get<Laporan>(`/inventory/laporan/${props.jenis}?${q}`) } catch (e) { galat.value = (e as Error).message; return }
  const gaya = document.createElement('style')
  gaya.textContent = `@page { size: A4 ${lap.value.kolom.length > 7 ? 'landscape' : 'portrait'}; margin: 12mm }`
  document.head.appendChild(gaya)
})
</script>

<template>
  <KertasA4 :judul="lap?.judul ?? 'Laporan inventory'" :siap="!!lap" :galat="galat" :lanskap="(lap?.kolom.length ?? 0) > 7">
    <template v-if="lap">
      <p v-if="!lap.baris.length">Tidak ada data pada rentang ini.</p>
      <table v-else class="dok">
        <thead><tr><th v-for="k in lap.kolom" :key="k.key" :class="{ angka: kolomAngka(k.key) }">{{ k.label }}</th></tr></thead>
        <tbody>
          <tr v-for="(b, n) in lap.baris" :key="n"><td v-for="k in lap.kolom" :key="k.key" :class="{ angka: kolomAngka(k.key) }">{{ sel(k.key, b[k.key]) }}</td></tr>
        </tbody>
      </table>
      <p v-if="lap.catatan" class="kecil">{{ lap.catatan }}</p>
      <p class="kecil">Dicetak {{ tanggalJam(dicetak) }} dari LIS.</p>
    </template>
  </KertasA4>
</template>
