<script setup lang="ts">
import { ref, watch } from 'vue'
import { NModal } from 'naive-ui'
import { get } from '@/api/client'
import { NAMA_STATUS_HASIL, tanggalJam } from '@/lib/format'

interface Riwayat { waktu: string; nilai_lama: string | null; nilai_baru: string | null; status_lama: string | null; status_baru: string | null; alasan: string | null; user_nama: string }
const props = defineProps<{ show: boolean; hasilId: number | null; judul: string }>()
const emit = defineEmits<{ 'update:show': [boolean] }>()
const data = ref<Riwayat[] | null>(null)
const galat = ref('')

watch(() => [props.show, props.hasilId], async () => {
  if (!props.show || props.hasilId == null) return
  data.value = null
  galat.value = ''
  try { data.value = await get<Riwayat[]>(`/hasil/${props.hasilId}/riwayat`) } catch (e) { galat.value = (e as Error).message }
})
const st = (s: string | null) => (s ? NAMA_STATUS_HASIL[s] ?? s : '')
</script>

<template>
  <NModal :show="show" preset="card" :title="`Riwayat ${judul}`" style="width: min(760px, 95vw)" @update:show="(v: boolean) => emit('update:show', v)">
    <p v-if="galat" class="galat">{{ galat }}</p>
    <p v-else-if="data && !data.length" class="redup">Belum ada perubahan sejak nilai pertama diisi.</p>
    <table v-else-if="data" class="tabel">
      <thead><tr><th>Waktu</th><th>Nilai</th><th>Status</th><th>Oleh</th><th>Alasan</th></tr></thead>
      <tbody>
        <tr v-for="(r, i) in data" :key="i">
          <td>{{ tanggalJam(r.waktu) }}</td>
          <td v-if="r.nilai_lama === r.nilai_baru">{{ r.nilai_baru ?? 'kosong' }}</td>
          <td v-else><span class="lama">{{ r.nilai_lama ?? 'kosong' }}</span> menjadi <strong>{{ r.nilai_baru ?? 'kosong' }}</strong></td>
          <td>{{ st(r.status_lama) }}<template v-if="r.status_baru !== r.status_lama"> menjadi {{ st(r.status_baru) }}</template></td>
          <td>{{ r.user_nama }}</td>
          <td>{{ r.alasan ?? '' }}</td>
        </tr>
      </tbody>
    </table>
  </NModal>
</template>

<style scoped>
.tabel { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
.tabel th { text-align: left; font-weight: 700; border-bottom: 1px solid var(--rule); padding: 0.35rem 0.4rem; }
.tabel td { border-bottom: 1px solid var(--rule-2); padding: 0.4rem; vertical-align: top; }
.lama { color: var(--ink-3); text-decoration: line-through; }
.galat { color: var(--critical); }
</style>
