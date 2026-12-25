<script setup lang="ts">
import { RotateCw } from 'lucide-vue-next'

/** Bagian Dashboard yang gagal dimuat (belum ada data): pesan dan "Coba lagi". Bagian lain tetap tampil. */
defineProps<{ pesan: string }>()
const emit = defineEmits<{ cobaLagi: [] }>()
</script>

<template>
  <div class="galat-bagian">
    <p><strong>Gagal memuat bagian ini.</strong> <span class="redup">{{ pesan }}</span></p>
    <button type="button" class="dasbor-tombol" @click="emit('cobaLagi')"><RotateCw :size="16" aria-hidden="true" />Coba lagi</button>
  </div>
</template>

<style scoped>
.galat-bagian { display: flex; align-items: center; gap: 0.6rem 1rem; flex-wrap: wrap; }
.galat-bagian p { margin: 0; }
.galat-bagian strong { color: var(--critical); }
</style>
