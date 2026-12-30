<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { MessageSquareText } from 'lucide-vue-next'
import type { Decision, OrderValidationNotes } from '@/api/types'
import { labValidationApi } from '@/api/validation'
import { tanggalJam } from '@/lib/format'
import WaStatusBadge from './WaStatusBadge.vue'

/**
 * Catatan dokter dari validasi lewat WhatsApp untuk satu order, baca saja.
 * Tidak tampil sama sekali bila order ini tidak punya permintaan validasi WhatsApp.
 */
const props = defineProps<{ orderId: number }>()

const daftar = ref<OrderValidationNotes[]>([])
const galat = ref('')

onMounted(async () => {
  try {
    daftar.value = await labValidationApi.byOrder(props.orderId)
  } catch (e) {
    galat.value = (e as Error).message
  }
})

function keputusan(d: Decision) {
  const oleh = d.by ? ` oleh ${d.by}` : ''
  const pada = d.at ? `, ${tanggalJam(d.at)}` : ''
  if (d.status === 'approved') return `Disetujui${oleh}${pada}`
  if (d.status === 'rerun_requested') return `Diminta ulang${oleh}${pada}`
  return 'Menunggu balasan dokter'
}
</script>

<template>
  <section v-if="daftar.length || galat" class="panel catatan-dokter" data-bagian="catatan-dokter" aria-labelledby="judul-catatan-dokter">
    <h2 id="judul-catatan-dokter"><MessageSquareText :size="18" aria-hidden="true" />Catatan dokter (WhatsApp)</h2>
    <p v-if="galat" class="redup">Catatan dokter belum bisa dimuat: {{ galat }}</p>
    <article v-for="p in daftar" :key="p.id" class="permintaan">
      <div class="kepala">
        <span>{{ p.doctor_name }} <span class="redup">kode <span class="kode">{{ p.reply_code }}</span></span></span>
        <WaStatusBadge :status="p.wa_status" />
      </div>
      <p class="keputusan">{{ keputusan(p.decision) }}</p>
      <ul v-if="p.notes.length" class="isi">
        <li v-for="(n, i) in p.notes" :key="i">
          <p>{{ n.text }}</p>
          <small class="redup">{{ n.by }}, <span class="kode">{{ tanggalJam(n.at) }}</span>, {{ n.source === 'whatsapp' ? 'lewat WhatsApp' : 'lewat aplikasi' }}</small>
        </li>
      </ul>
      <p v-else class="redup">Tidak ada catatan.</p>
    </article>
  </section>
</template>

<style scoped>
.catatan-dokter { padding: 0.8rem 1rem; margin-bottom: 1rem; }
.catatan-dokter h2 { font-size: 1.05rem; margin: 0 0 0.5rem; display: flex; gap: 0.4rem; align-items: center; }
.permintaan + .permintaan { border-top: 1px solid var(--rule-2); margin-top: 0.6rem; padding-top: 0.6rem; }
.kepala { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.keputusan { margin: 0.2rem 0 0.4rem; color: var(--ink-2); }
.isi { list-style: none; margin: 0; padding: 0; }
.isi li { border-left: 3px solid var(--steel); padding: 0.2rem 0 0.2rem 0.6rem; margin-bottom: 0.4rem; }
.isi p { margin: 0; }
</style>
