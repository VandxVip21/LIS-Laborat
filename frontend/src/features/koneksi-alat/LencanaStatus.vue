<script setup lang="ts">
import { computed } from 'vue'
import { CircleCheck, CircleSlash, Hourglass, Unplug } from 'lucide-vue-next'
import type { InstrumentStatus } from '@/api/instruments'
import { STATUS_TAMPIL } from './tampilan'

/** Status alat: selalu ikon + teks, tidak hanya warna. */
const props = defineProps<{ status: InstrumentStatus }>()
const IKON = { online: CircleCheck, waiting: Hourglass, offline: Unplug, inactive: CircleSlash }
const t = computed(() => STATUS_TAMPIL[props.status])
</script>

<template>
  <span class="lencana" :class="`nada-${t.nada}`">
    <component :is="IKON[status]" :size="16" aria-hidden="true" />{{ t.teks }}
  </span>
</template>

<style scoped>
.lencana { display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 700; white-space: nowrap; }
.nada-baik { color: var(--good); }
.nada-netral { color: var(--steel); }
.nada-buruk { color: var(--critical); }
.nada-mati { color: var(--ink-3); }
</style>
