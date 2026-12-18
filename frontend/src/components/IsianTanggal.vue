<script setup lang="ts">
import { NDatePicker } from 'naive-ui'

/**
 * Pemilih tanggal/bulan berformat hari-bulan-tahun di semua browser (input type="date" bawaan mengikuti bahasa
 * browser, mis. 12/18/2026). Nilainya tetap string 'yyyy-MM-dd' (atau 'yyyy-MM' untuk bulan) seperti dikirim ke API.
 */
const props = withDefaults(defineProps<{
  modelValue: string | null | undefined
  jenis?: 'date' | 'month'
  maks?: string
  kecil?: boolean
  clearable?: boolean
}>(), { jenis: 'date', maks: undefined, kecil: false, clearable: false })
const emit = defineEmits<{ 'update:modelValue': [string] }>()  // dikosongkan -> ''

function lewatMaks(ts: number): boolean {
  if (!props.maks) return false
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  const teks = props.jenis === 'month' ? `${d.getFullYear()}-${p(d.getMonth() + 1)}`
    : `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  return teks > props.maks
}
</script>

<template>
  <NDatePicker :formatted-value="modelValue || null" :type="jenis"
    :value-format="jenis === 'month' ? 'yyyy-MM' : 'yyyy-MM-dd'" :format="jenis === 'month' ? 'MM-yyyy' : 'dd-MM-yyyy'"
    :is-date-disabled="lewatMaks" :clearable="clearable" :size="kecil ? 'small' : 'medium'"
    :style="{ width: kecil ? '140px' : '160px' }"
    @update:formatted-value="(v: string | null) => emit('update:modelValue', v ?? '')" />
</template>
