<script setup lang="ts">
import { NFormItem, NInput, NInputNumber, NSelect, NSwitch, type SelectOption } from 'naive-ui'
import type { Field, Opsi } from './entitas'

defineProps<{ field: Field; opsi?: Opsi[] }>()
const nilai = defineModel<unknown>()
</script>

<template>
  <NFormItem :label="field.label" :required="field.wajib" :feedback="field.bantuan" :show-feedback="!!field.bantuan">
    <NSwitch v-if="field.jenis === 'saklar'" v-model:value="nilai as boolean" />
    <NSelect v-else-if="field.jenis === 'pilih'" v-model:value="nilai as string" :options="(field.opsi ?? opsi ?? []) as SelectOption[]"
      filterable :clearable="!field.wajib" />
    <NInputNumber v-else-if="field.jenis === 'angka'" v-model:value="nilai as number" :show-button="false" clearable />
    <NInput v-else-if="field.jenis === 'panjang'" v-model:value="nilai as string" type="textarea" :autosize="{ minRows: 2 }" />
    <NInput v-else :value="(nilai as string) ?? ''" @update:value="nilai = $event" />
  </NFormItem>
</template>

<style scoped>
:deep(.n-form-item-feedback-wrapper) { color: var(--ink-3); font-size: 0.82rem; }
</style>
