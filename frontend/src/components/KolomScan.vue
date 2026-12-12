<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/** Kolom untuk pembaca barcode/RFID (bekerja seperti keyboard: ketik lalu Enter).
 *  Kembali fokus setelah setiap scan dan saat jendela kembali aktif. */
const props = defineProps<{ label: string; sibuk?: boolean }>()
const emit = defineEmits<{ scan: [string] }>()
const nilai = ref('')
const input = ref<HTMLInputElement | null>(null)

function kirim() {
  const v = nilai.value.trim()
  nilai.value = ''
  if (v && !props.sibuk) emit('scan', v)
  fokus()
}
function fokus() { setTimeout(() => input.value?.focus(), 0) }
defineExpose({ fokus })
onMounted(() => { fokus(); window.addEventListener('focus', fokus) })
onBeforeUnmount(() => window.removeEventListener('focus', fokus))
</script>

<template>
  <label class="scan">
    <span>{{ label }}</span>
    <input ref="input" v-model="nilai" type="text" inputmode="none" autocomplete="off" spellcheck="false"
      placeholder="Arahkan pembaca ke barcode, atau ketik lalu tekan Enter" @keydown.enter.prevent="kirim" />
  </label>
</template>

<style scoped>
.scan { display: block; }
.scan span { display: block; font-weight: 700; margin-bottom: 0.35rem; }
input { width: 100%; font: 1.35rem/1.2 var(--mono); padding: 0.7rem 0.9rem; border: 2px solid var(--steel); border-radius: 6px;
  background: #fff; color: var(--ink); letter-spacing: 0.03em; }
input:focus { outline: 3px solid #b9d3e6; outline-offset: 0; }
input::placeholder { font-family: var(--sans); font-size: 0.95rem; color: var(--ink-3); letter-spacing: 0; }
</style>
