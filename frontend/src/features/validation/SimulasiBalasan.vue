<script setup lang="ts">
import { ref, watch } from 'vue'

/**
 * HANYA MODE DEMO (mock MSW). Menyimulasikan balasan WhatsApp dokter yang di produksi dibaca backend dari
 * webhook gateway. Komponen ini dimuat dengan import dinamis hanya bila import.meta.env.MODE === 'mock', jadi
 * tidak masuk bundel produksi; endpoint /__mock/doctor-reply hanya ada di MSW.
 */
const props = defineProps<{
  /** Permintaan tetap (halaman dokter). */
  requestId?: number
  /** Pilihan permintaan (layar lab). */
  pilihan?: { id: number; label: string }[]
}>()
const emit = defineEmits<{ terkirim: [] }>()

type Opsi = { label: string; command: 'approve' | 'rerun' | 'note' | 'ack' | 'unrecognized'; note?: string; text?: string; from_other?: boolean }
const OPSI: Opsi[] = [
  { label: 'SETUJU', command: 'approve' },
  { label: 'SETUJU + catatan', command: 'approve', note: 'Lanjutkan koreksi kalium, cek ulang 6 jam.' },
  { label: 'ULANG + alasan', command: 'rerun', note: 'Curiga hemolisis, mohon ambil sampel ulang.' },
  { label: 'CATATAN', command: 'note', note: 'Mohon kabari DPJP setelah hasil terbit.' },
  { label: 'TERIMA', command: 'ack' },
  { label: 'Tidak dikenali', command: 'unrecognized', text: 'Oke, nanti saya lihat' },
  { label: 'Dari nomor lain', command: 'approve', from_other: true },
]

const dipilih = ref<number | null>(props.requestId ?? props.pilihan?.[0]?.id ?? null)
watch(() => props.pilihan, (p) => { if (dipilih.value === null && p?.length) dipilih.value = p[0]!.id })
const pesan = ref('')

async function kirim(o: Opsi) {
  if (dipilih.value === null) return
  const res = await fetch('/api/v1/__mock/doctor-reply', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request_id: dipilih.value, command: o.command, note: o.note, text: o.text, from_other: o.from_other }),
  }).catch(() => null)
  pesan.value = res?.ok ? `Balasan "${o.label}" disimulasikan.` : 'Simulasi gagal.'
  emit('terkirim')
}
</script>

<template>
  <details class="demo-mock">
    <summary>Demo: simulasikan balasan dokter</summary>
    <p class="ket">Hanya mode demo (mock). Di produksi balasan datang dari WhatsApp dan dibaca backend.</p>
    <label v-if="pilihan?.length" class="pilih">
      Permintaan
      <select v-model.number="dipilih">
        <option v-for="p in pilihan" :key="p.id" :value="p.id">{{ p.label }}</option>
      </select>
    </label>
    <div class="opsi">
      <button v-for="o in OPSI" :key="o.label" type="button" @click="kirim(o)">{{ o.label }}</button>
    </div>
    <p class="ket" aria-live="polite">{{ pesan }}</p>
  </details>
</template>

<style scoped>
.demo-mock { border: 1px dashed #b9c6c3; border-radius: 6px; padding: 0.45rem 0.7rem; background: #fbfcfc; font-size: 0.88rem; }
.demo-mock summary { cursor: pointer; color: var(--ink-2); font-weight: 700; min-height: 32px; display: flex; align-items: center; }
.ket { margin: 0.3rem 0; color: var(--ink-3); }
.pilih { display: flex; gap: 0.5rem; align-items: center; margin: 0.3rem 0; }
.pilih select { font: inherit; padding: 0.25rem 0.4rem; }
.opsi { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.opsi button { font: inherit; min-height: 36px; padding: 0.25rem 0.6rem; border: 1px solid #b9c6c3; border-radius: 4px;
  background: var(--surface); cursor: pointer; }
</style>
