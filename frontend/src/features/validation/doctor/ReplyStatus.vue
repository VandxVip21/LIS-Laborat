<script setup lang="ts">
import { computed, type Component } from 'vue'
import { CircleCheck, Hourglass, MessageSquareText, MessageSquareWarning, RefreshCw, RotateCcw } from 'lucide-vue-next'
import type { ValidationRequestDetail } from '@/api/types'
import { jam } from '@/lib/format'
import { statusBalasan, type NadaStatus } from './alur'
import { INTERVAL_STATUS_MS } from './useValidasiDokter'

/** Status terkini permintaan dari sisi dokter: dari balasan WhatsApp yang sudah dibaca backend. */
const props = defineProps<{
  detail: Pick<ValidationRequestDetail, 'decision' | 'doctor_reply' | 'notes'>
  diperbarui: number | null
  galatPembaruan: string | null
}>()

const IKON: Record<NadaStatus, Component> = {
  menunggu: Hourglass, baik: CircleCheck, ulang: RotateCcw, info: MessageSquareText, peringatan: MessageSquareWarning,
}
const s = computed(() => statusBalasan(props.detail))
const pukulDetik = (ms: number) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .format(new Date(ms))
</script>

<template>
  <section class="status" :class="`nada-${s.nada}`" aria-labelledby="judul-status">
    <h2 class="label-status">Status permintaan</h2>
    <div class="isi-status" role="status" aria-live="polite">
      <component :is="IKON[s.nada]" :size="22" class="ikon" aria-hidden="true" />
      <div>
        <p id="judul-status" class="judul">{{ s.judul }}</p>
        <p v-if="s.rincian" class="rincian">{{ s.rincian }}</p>
      </div>
    </div>

    <ul v-if="detail.notes.length" class="catatan" aria-label="Catatan dokter">
      <li v-for="(c, i) in detail.notes" :key="i">
        <span class="teks-catatan">“{{ c.text }}”</span>
        <span class="redup">{{ c.by }}, pukul <span class="angka">{{ jam(c.at) }}</span>{{ c.source === 'whatsapp' ? ', lewat WhatsApp' : '' }}</span>
      </li>
    </ul>

    <p class="segar">
      <RefreshCw :size="14" aria-hidden="true" />
      <span v-if="galatPembaruan" class="galat-segar">{{ galatPembaruan }}</span>
      <span v-else>
        Diperbarui otomatis tiap {{ INTERVAL_STATUS_MS / 1000 }} detik<template v-if="diperbarui">,
        terakhir pukul <span class="angka">{{ pukulDetik(diperbarui) }}</span></template>.
      </span>
    </p>
  </section>
</template>

<style scoped>
.status { display: flex; flex-direction: column; gap: 0.55rem; padding: 0.8rem 0.9rem; border-radius: 8px;
  border: 1px solid var(--rule); background: var(--surface); border-left-width: 5px; }
.label-status { margin: 0; font-size: 0.8rem; font-weight: 700; color: var(--ink-3); }
.isi-status { display: flex; gap: 0.55rem; align-items: flex-start; }
.ikon { flex: none; margin-top: 0.05rem; }
.judul { margin: 0; font-weight: 900; font-size: 1.05rem; line-height: 1.3; }
.rincian { margin: 0.2rem 0 0; color: var(--ink-2); }
.nada-menunggu { border-left-color: var(--warning); background: var(--warning-bg); }
.nada-menunggu .ikon, .nada-menunggu .judul { color: var(--warning-ink); }
.nada-peringatan { border-left-color: var(--warning); background: var(--warning-bg); }
.nada-peringatan .ikon, .nada-peringatan .judul { color: var(--warning-ink); }
.nada-baik { border-left-color: var(--good); background: var(--good-bg); }
.nada-baik .ikon, .nada-baik .judul { color: var(--good); }
.nada-ulang, .nada-info { border-left-color: var(--steel); background: var(--steel-bg); }
.nada-ulang .ikon, .nada-ulang .judul, .nada-info .ikon, .nada-info .judul { color: var(--steel); }
.catatan { list-style: none; margin: 0; padding: 0.45rem 0 0; border-top: 1px solid rgba(29, 43, 42, 0.1); display: grid; gap: 0.35rem; }
.catatan li { display: flex; flex-direction: column; }
.teks-catatan { font-style: italic; }
.catatan .redup { font-size: 0.85rem; }
.segar { display: flex; align-items: center; gap: 0.35rem; margin: 0; font-size: 0.82rem; color: var(--ink-3); }
.galat-segar { color: #8f1f20; font-weight: 700; }
</style>
