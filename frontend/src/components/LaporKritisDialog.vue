<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NCheckbox, NDatePicker, NInput, NModal, NSelect } from 'naive-ui'

export interface LaporKritis { dilaporkan_ke: string; via: string; read_back: boolean; waktu_lapor: string | null }

/** Formulir laporan nilai kritis: kepada siapa, lewat apa, dan apakah dibacakan ulang. */
const props = defineProps<{ show: boolean; keterangan: string; sibuk?: boolean }>()
const emit = defineEmits<{ 'update:show': [boolean]; simpan: [LaporKritis] }>()
const ke = ref('')
const via = ref<string | null>('TELEPON')
const readBack = ref(false)
const waktu = ref<number | null>(null)
const VIA = [
  { label: 'Telepon', value: 'TELEPON' }, { label: 'WhatsApp', value: 'WA' },
  { label: 'Langsung', value: 'LANGSUNG' }, { label: 'Sistem', value: 'SISTEM' },
]
/** Laporan lisan wajib dibacakan ulang oleh penerima; server menolak bila tidak. */
const lisan = computed(() => via.value === 'TELEPON' || via.value === 'LANGSUNG')
const bisaSimpan = computed(() => !!ke.value.trim() && !!via.value && (!lisan.value || readBack.value))
watch(() => props.show, (b) => { if (b) { ke.value = ''; via.value = 'TELEPON'; readBack.value = false; waktu.value = null } })

function simpan() {
  if (!bisaSimpan.value || !via.value) return false
  emit('simpan', { dilaporkan_ke: ke.value.trim(), via: via.value, read_back: readBack.value,
    waktu_lapor: waktu.value ? new Date(waktu.value).toISOString() : null })
  return false
}
</script>

<template>
  <NModal :show="show" preset="dialog" type="error" title="Lapor nilai kritis" positive-text="Simpan laporan" negative-text="Batal"
    :loading="sibuk" :positive-button-props="{ disabled: !bisaSimpan }"
    @update:show="(v: boolean) => emit('update:show', v)" @positive-click="simpan">
    <p class="ket">{{ keterangan }}</p>
    <div class="isian">
      <label>Dilaporkan kepada<NInput v-model:value="ke" placeholder="Nama dokter/perawat penerima" maxlength="100" /></label>
      <label>Lewat<NSelect v-model:value="via" :options="VIA" /></label>
      <label>Waktu lapor<NDatePicker v-model:value="waktu" type="datetime" clearable placeholder="Sekarang" format="dd-MM-yyyy HH.mm" /></label>
      <NCheckbox v-model:checked="readBack">Penerima membacakan ulang nilainya (read back)</NCheckbox>
      <p v-if="lisan && !readBack" class="wajib">Laporan lewat telepon atau langsung wajib read back: minta penerima mengulang
        nilai yang Anda sebutkan, cocokkan, lalu centang.</p>
    </div>
  </NModal>
</template>

<style scoped>
.ket { font-weight: 700; margin: 0 0 0.8rem; }
.isian { display: grid; gap: 0.7rem; }
.wajib { margin: 0; font-size: 0.85rem; color: var(--ink-2); }
.isian label { display: grid; gap: 0.25rem; font-size: 0.9rem; color: var(--ink-2); }
</style>
