<script setup lang="ts">
import { ref, watch } from 'vue'
import { NModal } from 'naive-ui'
import { X } from 'lucide-vue-next'
import type { CriticalCase, CriticalReportBody } from '@/api/types'
import { jam } from '@/lib/format'
import HandleForm from './HandleForm.vue'
import { batasKritis } from './logika'

/**
 * Formulir penanganan nilai kritis yang dibuka dari halaman Nilai kritis oleh Dokter PK (keputusan 21-12-2026).
 * Dialog biasa, bukan alarm: tanpa bunyi, tanpa denyut, bisa ditutup (Esc atau "Tutup"). Isian sama dengan formulir
 * di modal alarm. Bila ditutup sebelum disimpan, kasus tetap "Ditangani" dan bisa dibuka lagi dari daftar.
 */
const props = defineProps<{ kasus: CriticalCase | null; sibuk: boolean; galat: string }>()
const emit = defineEmits<{ tutup: []; simpan: [CriticalReportBody] }>()

// Kasus terakhir tetap dirender selama animasi tutup, supaya isi modal tidak kosong saat menghilang.
const tampil = ref<CriticalCase | null>(null)
watch(() => props.kasus, (k) => { if (k) tampil.value = k }, { immediate: true })
</script>

<template>
  <NModal :show="!!kasus" :mask-closable="false" :auto-focus="true" @update:show="(v: boolean) => { if (!v) emit('tutup') }">
    <div v-if="tampil" class="lapor-dialog" role="dialog" aria-modal="true" aria-labelledby="judul-lapor-dialog">
      <header class="kepala">
        <h2 id="judul-lapor-dialog">Catat laporan nilai kritis</h2>
        <button type="button" class="tutup" aria-label="Tutup" @click="emit('tutup')"><X :size="20" aria-hidden="true" /></button>
      </header>
      <div class="ringkas">
        <p><strong>{{ tampil.patient.name }}</strong> <span class="kode">{{ tampil.patient.mrn }}</span>, {{ tampil.patient.ward }}</p>
        <p>
          {{ tampil.parameter }} <strong class="kode nilai">{{ tampil.value }}</strong> <span class="kode">{{ tampil.unit }}</span>
          <span class="redup"> Batas {{ batasKritis(tampil) }}. Hasil keluar {{ jam(tampil.resulted_at) }}.</span>
        </p>
      </div>
      <HandleForm :key="tampil.id" :kasus="tampil" :sibuk="sibuk" :galat-server="galat" @simpan="(b) => emit('simpan', b)" />
    </div>
  </NModal>
</template>

<style scoped>
.lapor-dialog {
  width: min(720px, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); overflow-y: auto; padding: 1rem 1.2rem 1.1rem;
  background: var(--surface); border-radius: 6px; box-shadow: 0 18px 50px rgba(29, 43, 42, 0.35);
}
.kepala { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 0.6rem; }
.kepala h2 { font-size: 1.2rem; margin: 0; }
.tutup {
  display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0;
  background: none; border: 1px solid transparent; border-radius: 4px; color: var(--ink-2); cursor: pointer;
}
.tutup:hover { border-color: var(--rule); }
.ringkas { margin-bottom: 0.9rem; padding-bottom: 0.7rem; border-bottom: 1px solid var(--rule); }
.ringkas p { margin: 0.15rem 0; }
.nilai { color: #a42526; font-size: 1.1rem; }
</style>
