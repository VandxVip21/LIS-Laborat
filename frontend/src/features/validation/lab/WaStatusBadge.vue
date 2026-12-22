<script setup lang="ts">
import { Check, CheckCheck, CircleCheck, Clock, MessageSquareWarning, RotateCcw, TimerOff, TriangleAlert, UserCheck } from 'lucide-vue-next'
import type { WaStatus } from '@/api/types'
import { NAMA_WA } from './logika'

/**
 * Status WhatsApp: selalu ikon + teks. Merah hanya untuk Gagal; kuning untuk yang masih menunggu dokter dan untuk
 * Balasan tidak dikenali; hijau untuk Disetujui; biru untuk Diminta ulang (tindakan lab); abu-abu untuk Kedaluwarsa.
 */
defineProps<{ status: WaStatus }>()
const IKON: Record<WaStatus, unknown> = {
  queued: Clock, sent: Check, read: CheckCheck, acknowledged: UserCheck, reply_unrecognized: MessageSquareWarning,
  failed: TriangleAlert, approved: CircleCheck, rerun_requested: RotateCcw, expired: TimerOff,
}
</script>

<template>
  <span class="wa" :class="status" :data-status="status">
    <component :is="IKON[status]" :size="16" aria-hidden="true" />{{ NAMA_WA[status] }}
  </span>
</template>

<style scoped>
.wa { display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 700; white-space: nowrap; }
.queued, .sent, .read, .acknowledged { color: var(--warning-ink); }
.reply_unrecognized { color: var(--warning-ink); background: var(--warning-bg); outline: 1px solid #f1d38a;
  border-radius: 3px; padding: 0 0.3rem; }
.failed { color: var(--critical); }
.approved { color: var(--good); }
.rerun_requested { color: var(--steel); }
.expired { color: var(--ink-2); }
</style>
