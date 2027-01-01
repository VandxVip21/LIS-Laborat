<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Search, UserPlus } from 'lucide-vue-next'
import type { Peran } from '@/api/tipe'
import { jam } from '@/lib/format'
import { peranBoleh } from '@/lib/peran'
import { tanggalPanjang } from './logika'

/**
 * Kepala halaman Dashboard: judul "Dashboard", tanggal lengkap, dan jam data terakhir berhasil dimuat.
 * Tombol hanya untuk peran yang boleh membuka halamannya (meta.peran di router/index.ts).
 */
const props = defineProps<{ peran: Peran; terakhir: Date | null }>()

// Tanggal mengikuti jam sekarang (bukan jam data), diperiksa tiap 30 detik supaya berganti lewat tengah malam.
const kini = ref(new Date())
let jeda: ReturnType<typeof setInterval> | undefined
onMounted(() => { jeda = setInterval(() => { kini.value = new Date() }, 30_000) })
onBeforeUnmount(() => clearInterval(jeda))

const PERAN_CARI: Peran[] = ['ADMIN', 'SAMPLING', 'ANALIS', 'DOKTER_PK', 'KASIR']
const PERAN_REGISTRASI: Peran[] = ['ADMIN', 'SAMPLING', 'ANALIS', 'KASIR']
const bolehCari = computed(() => peranBoleh(props.peran, PERAN_CARI))
const bolehRegistrasi = computed(() => peranBoleh(props.peran, PERAN_REGISTRASI))
</script>

<template>
  <header class="kepala-dashboard">
    <div class="teks">
      <h1>Dashboard</h1>
      <p class="keterangan">
        {{ tanggalPanjang(kini) }}.
        <template v-if="terakhir">Diperbarui otomatis, terakhir pukul {{ jam(terakhir.toISOString()) }}.</template>
        <template v-else>Diperbarui otomatis tiap menit.</template>
      </p>
    </div>
    <div v-if="bolehCari || bolehRegistrasi" class="aksi">
      <RouterLink v-if="bolehCari" :to="{ name: 'order' }" class="dasbor-tombol">
        <Search :size="18" aria-hidden="true" />Cari pasien atau order
      </RouterLink>
      <RouterLink v-if="bolehRegistrasi" :to="{ name: 'registrasi' }" class="dasbor-tombol primer">
        <UserPlus :size="18" aria-hidden="true" />Registrasi pasien
      </RouterLink>
    </div>
  </header>
</template>

<style scoped>
.kepala-dashboard { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem 1.5rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
.teks { min-width: 0; }
h1 { font-size: 1.6rem; }
.keterangan { margin: 0.3rem 0 0; color: var(--ink-2); }
.aksi { display: flex; gap: 0.6rem; flex-wrap: wrap; }
</style>
