<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { NAutoComplete, NButton, NCheckbox, NCheckboxGroup, NDatePicker, NInput, NRadio, NRadioGroup } from 'naive-ui'
import type { CriticalAction, CriticalCase, CriticalReportBody, ReportMethod } from '@/api/types'
import { NAMA_CARA, NAMA_TINDAKAN, periksaLaporan, type GalatLaporan, type IsianLaporan } from './logika'

/**
 * Formulir penanganan nilai kritis. Muncul setelah "Tangani"; kasus tetap terbuka sampai laporan disimpan.
 * Wajib: minimal satu tindakan, nama penerima, dan read-back. Laporan ke DPJP/ruang tetap dilakukan
 * analis langsung (telepon/datang); WhatsApp ke dokter PK dikirim sistem terpisah.
 */
const props = defineProps<{ kasus: CriticalCase; sibuk?: boolean; galatServer?: string }>()
const emit = defineEmits<{ simpan: [CriticalReportBody] }>()

const isi = reactive<IsianLaporan>({
  actions: [], receiver_name: '', receiver_role: '', reported_at: Date.now(), method: 'phone', read_back: false, note: '',
})
const dicoba = ref(false)
const galat = computed<GalatLaporan>(() => (dicoba.value ? periksaLaporan(isi, props.kasus.resulted_at) : {}))
const adaGalat = computed(() => Object.keys(galat.value).length > 0)

const TINDAKAN = (Object.keys(NAMA_TINDAKAN) as CriticalAction[]).map((v) => ({ value: v, label: NAMA_TINDAKAN[v] }))
const CARA = (Object.keys(NAMA_CARA) as ReportMethod[]).map((v) => ({ value: v, label: NAMA_CARA[v] }))
const JABATAN = ['DPJP', 'Dokter jaga', 'Perawat penanggung jawab', 'Kepala ruangan', 'Bidan jaga']
const saranJabatan = computed(() => JABATAN.filter((j) => j.toLowerCase().includes(isi.receiver_role.toLowerCase()))
  .map((j) => ({ label: j, value: j })))
const id = (n: string) => `lapor-${props.kasus.id}-${n}`

function simpan() {
  dicoba.value = true
  if (adaGalat.value || props.sibuk) return
  emit('simpan', {
    actions: [...isi.actions], receiver_name: isi.receiver_name.trim(), receiver_role: isi.receiver_role.trim(),
    reported_at: new Date(isi.reported_at!).toISOString(), method: isi.method, read_back: true,
    ...(isi.note.trim() ? { note: isi.note.trim() } : {}),
  })
}
</script>

<template>
  <form class="form" novalidate @submit.prevent="simpan">
    <p class="arah">Laporkan nilainya langsung ke DPJP atau ruang perawatan, minta penerima mengulang nilainya, lalu catat di sini.</p>

    <fieldset :aria-describedby="galat.actions ? id('g-actions') : undefined">
      <legend>Tindakan yang sudah dilakukan</legend>
      <NCheckboxGroup v-model:value="isi.actions" class="pilihan">
        <NCheckbox v-for="t in TINDAKAN" :key="t.value" :value="t.value" :label="t.label" />
      </NCheckboxGroup>
      <p v-if="galat.actions" :id="id('g-actions')" class="galat">{{ galat.actions }}</p>
    </fieldset>

    <div class="baris">
      <label>
        <span>Nama penerima laporan</span>
        <NInput v-model:value="isi.receiver_name" maxlength="100" placeholder="mis. dr. Andi"
          :status="galat.receiver_name ? 'error' : undefined" :input-props="{ 'aria-describedby': galat.receiver_name ? id('g-nama') : undefined }" />
        <small v-if="galat.receiver_name" :id="id('g-nama')" class="galat">{{ galat.receiver_name }}</small>
      </label>
      <label>
        <span>Jabatan</span>
        <NAutoComplete v-model:value="isi.receiver_role" :options="saranJabatan" maxlength="60" placeholder="mis. DPJP" />
      </label>
    </div>

    <div class="baris">
      <label>
        <span>Waktu lapor</span>
        <NDatePicker v-model:value="isi.reported_at" type="datetime" format="dd-MM-yyyy HH.mm" :status="galat.reported_at ? 'error' : undefined" />
        <small v-if="galat.reported_at" class="galat">{{ galat.reported_at }}</small>
      </label>
      <fieldset>
        <legend>Cara lapor</legend>
        <NRadioGroup v-model:value="isi.method" class="pilihan">
          <NRadio v-for="c in CARA" :key="c.value" :value="c.value" :label="c.label" />
        </NRadioGroup>
      </fieldset>
    </div>

    <div class="readback" :class="{ salah: galat.read_back }">
      <NCheckbox v-model:checked="isi.read_back">
        <strong>Penerima sudah mengulang nilai (read-back)</strong>
      </NCheckbox>
      <small :class="galat.read_back ? 'galat' : 'redup'">{{ galat.read_back ?? 'Wajib. Sebutkan nilai dan satuannya, minta penerima mengulangnya, cocokkan.' }}</small>
    </div>

    <label>
      <span>Catatan <span class="redup">(opsional)</span></span>
      <NInput v-model:value="isi.note" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" maxlength="500" />
    </label>

    <p v-if="galatServer" class="galat" role="alert">{{ galatServer }}</p>
    <p v-if="adaGalat" class="galat ringkas" role="alert">Laporan belum bisa disimpan. Lengkapi isian yang ditandai.</p>
    <div class="kaki">
      <NButton attr-type="submit" type="primary" size="large" :loading="sibuk" :disabled="sibuk">Simpan dan tutup kasus</NButton>
    </div>
  </form>
</template>

<style scoped>
.form { display: grid; gap: 0.85rem; }
.arah { margin: 0; color: var(--ink-2); }
fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
legend, label > span { display: block; font-weight: 700; font-size: 0.9rem; color: var(--ink-2); margin-bottom: 0.3rem; padding: 0; }
label { display: grid; gap: 0.1rem; }
.pilihan { display: flex; flex-wrap: wrap; gap: 0.4rem 1.2rem; }
.baris { display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem; }
.readback { display: grid; gap: 0.25rem; padding: 0.6rem 0.75rem; border: 1px solid var(--rule); border-radius: 4px; background: var(--page); }
.readback.salah { border-color: var(--critical); background: var(--critical-bg); }
.galat { color: var(--critical); font-weight: 700; font-size: 0.86rem; margin: 0.2rem 0 0; }
.ringkas { margin: 0; }
.kaki { display: flex; justify-content: flex-end; }
</style>
