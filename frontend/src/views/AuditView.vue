<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { NDatePicker, NPagination, NSelect } from 'naive-ui'
import { get } from '@/api/client'
import { tanggalJam } from '@/lib/format'

interface BarisAudit { id: number; waktu: string; user_id: number | null; user_nama: string | null; aksi: string; tabel: string | null; ref_id: number | null; detail: Record<string, unknown> | null; ip_address: string | null }
const AKSI = ['MASUK', 'GAGAL_MASUK', 'KELUAR', 'GANTI_PASSWORD', 'DAFTAR_PASIEN', 'UBAH_PASIEN', 'BUAT_ORDER', 'BATAL_ORDER', 'BATAL_ITEM',
  'CETAK_LABEL', 'CETAK_HASIL', 'VERIFIKASI_HASIL', 'VALIDASI_HASIL', 'KEMBALIKAN_HASIL', 'LAPOR_KRITIS', 'TANPA_PEMISAHAN_TUGAS',
  'KOREKSI_HASIL', 'UBAH_MASTER', 'LIHAT_PASIEN', 'LIHAT_HASIL', 'EKSPOR_PASIEN', 'MFA_AKTIF', 'RESET_MFA', 'BUKA_KUNCI', 'SAMPAIKAN_REVISI', 'NILAI_DI_LUAR_BATAS', 'SIMPAN_SPESIMEN', 'MUSNAH_SPESIMEN', 'INPUT_QC'].sort()
interface Integritas { jumlah: number; utuh: boolean; rusak_pada: number | null; hash_terakhir: string | null }
const integritas = ref<Integritas | null>(null)
const rentang = ref<[number, number] | null>(null)
const aksi = ref<string | null>(null)
const userId = ref<number | null>(null)
const pengguna = ref<{ label: string; value: number }[]>([])
const halaman = ref(1)
const PER = 50
const total = ref(0)
const data = ref<BarisAudit[]>([])
const galat = ref('')

const tgl = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
async function muat() {
  const q = new URLSearchParams({ halaman: String(halaman.value), per: String(PER) })
  if (rentang.value) { q.set('dari', tgl(rentang.value[0])); q.set('sampai', tgl(rentang.value[1])) }
  if (aksi.value) q.set('aksi', aksi.value)
  if (userId.value) q.set('user_id', String(userId.value))
  try {
    const r = await get<{ total: number; data: BarisAudit[] }>(`/audit?${q}`)
    total.value = r.total
    data.value = r.data
    galat.value = ''
  } catch (e) {
    galat.value = (e as Error).message
  }
}
watch([rentang, aksi, userId], () => { if (halaman.value !== 1) halaman.value = 1; else muat() })
watch(halaman, muat)
onMounted(async () => {
  muat()
  get<Integritas>('/audit/integritas').then((r) => (integritas.value = r)).catch(() => {})
  const u = await get<{ id: number; nama: string; username: string }[]>('/users')
  pengguna.value = u.map((x) => ({ label: `${x.nama} (${x.username})`, value: x.id }))
})
const ringkas = (d: Record<string, unknown> | null) => (d ? Object.entries(d).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ') : '')
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Audit log</h1>
      <p>Jejak masuk, perubahan data, pembatalan, cetak, verifikasi, validasi, dan koreksi hasil. Terbaru di atas.</p>
    </header>
    <div v-if="integritas" class="integritas" :class="integritas.utuh ? 'utuh' : 'rusak'" role="status">
      <strong>{{ integritas.utuh ? 'Rantai hash utuh' : `Audit log rusak mulai catatan ke-${integritas.rusak_pada}` }}</strong>
      <span v-if="integritas.utuh">{{ integritas.jumlah }} catatan diperiksa. Tidak ada catatan yang diubah atau dihapus.</span>
      <span v-else>Ada catatan yang diubah atau dihapus langsung di database. Laporkan ke penanggung jawab lab dan bandingkan dengan backup.</span>
      <span v-if="integritas.hash_terakhir" class="hash">Hash terakhir <code>{{ integritas.hash_terakhir.slice(0, 16) }}…</code></span>
    </div>
    <div class="filter">
      <NDatePicker v-model:value="rentang" type="daterange" clearable format="dd-MM-yyyy" start-placeholder="Dari" end-placeholder="Sampai" />
      <NSelect v-model:value="aksi" :options="AKSI.map((a) => ({ label: a, value: a }))" clearable filterable placeholder="Semua aksi" style="width: 200px" />
      <NSelect v-model:value="userId" :options="pengguna" clearable filterable placeholder="Semua pengguna" style="width: 260px" />
      <span class="redup">{{ total }} catatan</span>
    </div>
    <p v-if="galat" class="galat">{{ galat }}</p>
    <table class="panel tabel">
      <thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Data</th><th>Rincian</th><th>IP</th></tr></thead>
      <tbody>
        <tr v-if="!data.length"><td colspan="6" class="redup">Tidak ada catatan untuk filter ini.</td></tr>
        <tr v-for="a in data" :key="a.id">
          <td class="nowrap">{{ tanggalJam(a.waktu) }}</td>
          <td>{{ a.user_nama ?? '' }}</td>
          <td><span class="kode">{{ a.aksi }}</span></td>
          <td>{{ a.tabel ?? '' }}<template v-if="a.ref_id"> #{{ a.ref_id }}</template></td>
          <td class="rinci">{{ ringkas(a.detail) }}</td>
          <td class="kode redup">{{ a.ip_address ?? '' }}</td>
        </tr>
      </tbody>
    </table>
    <NPagination v-if="total > PER" v-model:page="halaman" :page-count="Math.ceil(total / PER)" class="paging" />
  </div>
</template>

<style scoped>
.integritas { display: flex; flex-wrap: wrap; gap: 0.3rem 1rem; align-items: baseline; padding: 0.7rem 1rem;
  border: 1px solid var(--rule); border-left-width: 4px; background: #fff; margin-bottom: 1rem; }
.integritas.utuh { border-left-color: var(--good); }
.integritas.rusak { border-left-color: var(--critical); }
.integritas .hash { color: var(--ink-2); margin-left: auto; }
.filter { display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; margin-bottom: 0.9rem; }
.tabel { width: 100%; border-collapse: separate; border-spacing: 0; overflow: hidden; font-size: 0.92rem; }
.tabel th { text-align: left; font-weight: 700; padding: 0.5rem 0.7rem; background: var(--page); border-bottom: 1px solid var(--rule); }
.tabel td { padding: 0.45rem 0.7rem; border-bottom: 1px solid var(--rule-2); vertical-align: top; }
.nowrap { white-space: nowrap; }
.rinci { color: var(--ink-2); max-width: 420px; overflow-wrap: anywhere; }
.paging { margin-top: 0.9rem; justify-content: flex-end; }
.galat { color: var(--critical); }
</style>
