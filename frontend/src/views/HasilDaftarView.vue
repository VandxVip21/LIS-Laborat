<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NTabPane, NTabs } from 'naive-ui'
import { get } from '@/api/client'
import type { OrderKerja } from '@/api/tipe'
import { tanggalJam } from '@/lib/format'

type Tahap = 'isi' | 'verifikasi' | 'validasi'
const route = useRoute()
const router = useRouter()
const tahap = ref<Tahap>((['isi', 'verifikasi', 'validasi'] as const).find((t) => t === route.query.tahap) ?? 'isi')
const daftar = ref<OrderKerja[]>([])
const galat = ref('')
const dimuat = ref(false)
let jeda: ReturnType<typeof setInterval>

async function muat(latar = false) {
  try {
    daftar.value = await get<OrderKerja[]>(`/hasil/daftar?tahap=${tahap.value}`, { latar })
    galat.value = ''
  } catch (e) {
    galat.value = (e as Error).message
  } finally {
    dimuat.value = true
  }
}
watch(tahap, (t) => { router.replace({ query: { tahap: t } }); dimuat.value = false; daftar.value = []; muat() })
onMounted(() => { muat(); jeda = setInterval(() => muat(true), 30_000) })
onBeforeUnmount(() => clearInterval(jeda))

const KOSONG: Record<Tahap, string> = {
  isi: 'Tidak ada order yang menunggu hasil.',
  verifikasi: 'Tidak ada hasil yang menunggu verifikasi.',
  validasi: 'Tidak ada hasil yang menunggu validasi.',
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Hasil</h1>
      <p>CITO dan nilai kritis di atas. Diperbarui tiap 30 detik.</p>
    </header>
    <NTabs v-model:value="tahap" type="line" animated>
      <NTabPane name="isi" tab="Perlu diisi" />
      <NTabPane name="verifikasi" tab="Perlu verifikasi" />
      <NTabPane name="validasi" tab="Perlu validasi" />
    </NTabs>
    <p v-if="galat" class="galat">{{ galat }}</p>
    <p v-else-if="dimuat && !daftar.length" class="redup">{{ KOSONG[tahap] }}</p>
    <table v-else-if="daftar.length" class="panel tabel">
      <thead>
        <tr><th>No. lab</th><th>Pasien</th><th>Order</th><th class="kanan">Kosong</th><th class="kanan">Draf</th>
          <th class="kanan">Terverifikasi</th><th class="kanan">Divalidasi</th><th>Catatan</th></tr>
      </thead>
      <tbody>
        <tr v-for="o in daftar" :key="o.id" tabindex="0" :class="{ kritis: o.kritis_belum_lapor }"
          @click="router.push({ name: 'hasil-order', params: { id: o.id } })"
          @keydown.enter="router.push({ name: 'hasil-order', params: { id: o.id } })">
          <td><span v-if="o.prioritas === 'CITO'" class="cito">CITO </span><span class="kode">{{ o.no_lab }}</span></td>
          <td><strong>{{ o.pasien_nama }}</strong> <span class="redup">{{ o.no_rm }}</span></td>
          <td>{{ tanggalJam(o.tgl_order) }}</td>
          <td class="kanan">{{ o.jumlah.KOSONG || '' }}</td>
          <td class="kanan">{{ o.jumlah.DRAFT || '' }}</td>
          <td class="kanan">{{ o.jumlah.VERIFIKASI || '' }}</td>
          <td class="kanan">{{ o.jumlah.VALIDASI || '' }}</td>
          <td>
            <span v-if="o.kritis_belum_lapor" class="flag flag-LL">Kritis belum dilapor</span>
            <span v-else-if="o.ada_kritis" class="redup">Ada nilai kritis (sudah dilapor)</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.tabel { width: 100%; border-collapse: separate; border-spacing: 0; margin-top: 0.8rem; overflow: hidden; }
.tabel th { text-align: left; font-weight: 700; padding: 0.55rem 0.7rem; border-bottom: 1px solid var(--rule); background: var(--page); }
.tabel td { padding: 0.55rem 0.7rem; border-bottom: 1px solid var(--rule-2); }
.tabel tbody tr { cursor: pointer; }
.tabel tbody tr:hover, .tabel tbody tr:focus-visible { background: var(--page); }
.tabel tr.kritis td:first-child { box-shadow: inset 4px 0 0 var(--critical); }
.kanan { text-align: right; font-variant-numeric: tabular-nums; }
.galat { color: var(--critical); }
</style>
