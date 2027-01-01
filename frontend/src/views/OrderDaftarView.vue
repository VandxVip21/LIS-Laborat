<script setup lang="ts">
import { h, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NDataTable, NDatePicker, NInput, NSelect, type DataTableColumns } from 'naive-ui'
import { get } from '@/api/client'
import type { OrderRingkas } from '@/api/tipe'
import { jam, NAMA_STATUS_ORDER } from '@/lib/format'

const router = useRouter()
const data = ref<OrderRingkas[]>([])
const memuat = ref(false)
const tgl = ref<number | null>(Date.now())
const status = ref<string | null>(null)
const prioritas = ref<string | null>(null)
const q = ref('')

const opsiStatus = Object.entries(NAMA_STATUS_ORDER).filter(([k]) => k !== 'VALIDASI').map(([value, label]) => ({ value, label }))

function isoLokal(t: number) {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function muat() {
  memuat.value = true
  const p = new URLSearchParams()
  if (q.value.trim()) p.set('q', q.value.trim())
  if (tgl.value && !q.value.trim()) p.set('tanggal', isoLokal(tgl.value))
  if (status.value) p.set('status', status.value)
  if (prioritas.value) p.set('prioritas', prioritas.value)
  try { data.value = await get<OrderRingkas[]>(`/order?${p}`) } finally { memuat.value = false }
}

let tunda: ReturnType<typeof setTimeout>
watch(q, () => { clearTimeout(tunda); tunda = setTimeout(muat, 300) })
watch([tgl, status, prioritas], muat)
onMounted(muat)

const kolom: DataTableColumns<OrderRingkas> = [
  { key: 'tgl_order', title: 'Jam', width: 70, render: (r) => jam(r.tgl_order) },
  { key: 'no_lab', title: 'No. lab', width: 130, render: (r) => h('span', { class: 'kode' }, r.no_lab) },
  { key: 'prioritas', title: '', width: 60, render: (r) => (r.prioritas === 'CITO' ? h('span', { class: 'cito' }, 'CITO') : '') },
  { key: 'pasien_nama', title: 'Pasien', render: (r) => h('span', [h('strong', r.pasien_nama), h('span', { class: 'redup' }, `  ${r.no_rm}`)]) },
  { key: 'unit_nama', title: 'Unit', render: (r) => r.unit_nama ?? '-' },
  { key: 'pemeriksaan', title: 'Pemeriksaan', ellipsis: { tooltip: true } },
  { key: 'lunas', title: 'Bayar', width: 80, render: (r) => (r.lunas ? h('span', { style: 'color: var(--good); font-weight: 700' }, 'Lunas') : h('span', { class: 'redup' }, 'Belum')) },
  { key: 'status', title: 'Status', width: 150, render: (r) => h('span', { class: `status s-${r.status}` }, NAMA_STATUS_ORDER[r.status] ?? r.status) },
]
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Daftar order</h1>
      <p>Cari order per tanggal, atau ketik no. lab, no. RM, atau nama untuk mencari di semua tanggal.</p>
    </header>
    <div class="filter">
      <NInput v-model:value="q" placeholder="No. lab, No. RM, atau nama" clearable class="f-cari" />
      <NDatePicker v-model:value="tgl" type="date" format="dd-MM-yyyy" :disabled="!!q.trim()" class="f-tanggal" />
      <NSelect v-model:value="status" :options="opsiStatus" placeholder="Semua status" clearable class="f-status" />
      <NSelect v-model:value="prioritas" :options="[{ label: 'CITO', value: 'CITO' }, { label: 'Rutin', value: 'RUTIN' }]" placeholder="Semua prioritas" clearable class="f-prioritas" />
    </div>
    <section class="panel">
      <NDataTable :columns="kolom" :data="data" :loading="memuat" size="small" :row-key="(r: OrderRingkas) => r.id"
        :row-props="(r: OrderRingkas) => ({ style: 'cursor: pointer', onClick: () => router.push({ name: 'order-detail', params: { id: r.id } }) })" />
      <p v-if="!memuat && !data.length" class="redup kosong">Tidak ada order untuk filter ini.</p>
    </section>
  </div>
</template>

<style scoped>
.filter { display: flex; gap: 0.6rem; flex-wrap: wrap; margin-bottom: 0.9rem; }
/* T-12: baris dipatah berdasarkan basis yang kecil (muat di 1024 px), lalu tiap filter melebar sampai lebar semula
   (280/160/190/170 px) di layar lebar. Basis besar + flex-shrink tidak cukup: dengan flex-wrap, item pindah baris
   lebih dulu sebelum sempat menyusut. */
.f-cari { flex: 1 1 14rem; max-width: 280px; }
.f-tanggal { flex: 1 1 8.5rem; max-width: 160px; }
.f-status { flex: 1 1 8.5rem; max-width: 190px; }
.f-prioritas { flex: 1 1 9rem; max-width: 170px; }
.kosong { padding: 0.8rem 1rem; margin: 0; }
:deep(.status) { font-size: 0.86rem; }
:deep(.s-SELESAI) { color: var(--good); font-weight: 700; }
:deep(.s-BATAL) { color: var(--ink-3); text-decoration: line-through; }
</style>
