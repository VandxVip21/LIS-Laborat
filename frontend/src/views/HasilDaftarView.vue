<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NForm, NFormItem, NInput, NModal, NSelect, NTab, NTabs, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { OrderKerja } from '@/api/tipe'
import { tanggalJam } from '@/lib/format'
import { FITUR_KRITIS_WA } from '@/features/critical/flag'

// Dimuat hanya bila flag aktif, supaya halaman Hasil tidak ikut membawa panel WhatsApp (dan drawer-nya) saat flag mati.
const PendingValidationList = FITUR_KRITIS_WA
  ? defineAsyncComponent(() => import('@/features/validation/lab/PendingValidationList.vue'))
  : null

type Tahap = 'isi' | 'verifikasi' | 'validasi' | 'revisi'
interface Revisi { id: number; order_id: number; no_lab: string; pasien_nama: string; dokter_pengirim: string | null; unit: string | null
  kode: string; nama: string; nilai_lama: string | null; nilai_baru: string | null; alasan: string; dikoreksi_oleh: string; dikoreksi_at: string }
const route = useRoute()
const router = useRouter()
const pesan = useMessage()
const tahap = ref<Tahap>((['isi', 'verifikasi', 'validasi', 'revisi'] as const).find((t) => t === route.query.tahap) ?? 'isi')
const revisi = ref<Revisi[]>([])
const VIA = [{ label: 'Telepon', value: 'TELEPON' }, { label: 'WhatsApp', value: 'WA' }, { label: 'Langsung', value: 'LANGSUNG' },
  { label: 'Lembar revisi dicetak dan dikirim', value: 'CETAK_ULANG' }, { label: 'Sistem (SIMRS)', value: 'SISTEM' }]
const sampaikan = ref<{ r: Revisi; disampaikan_ke: string; via: string; keterangan: string } | null>(null)
const galatSampaikan = ref('')
async function simpanSampaikan() {
  if (!sampaikan.value) return
  galatSampaikan.value = ''
  const { r, ...isi } = sampaikan.value
  try {
    await post(`/hasil/revisi/${r.id}/sampaikan`, isi)
    pesan.success(`Revisi ${r.kode} ${r.no_lab} dicatat tersampaikan.`)
    sampaikan.value = null
    muat()
  } catch (e) {
    galatSampaikan.value = (e as Error).message
  }
}
const daftar = ref<OrderKerja[]>([])
const galat = ref('')
const dimuat = ref(false)
let jeda: ReturnType<typeof setInterval>

async function muat(latar = false) {
  try {
    if (tahap.value === 'revisi') revisi.value = await get<Revisi[]>('/hasil/revisi', { latar })
    else daftar.value = await get<OrderKerja[]>(`/hasil/daftar?tahap=${tahap.value}`, { latar })
    galat.value = ''
  } catch (e) {
    galat.value = (e as Error).message
  } finally {
    dimuat.value = true
  }
}
watch(tahap, (t) => { router.replace({ query: { tahap: t } }); dimuat.value = false; daftar.value = []; revisi.value = []; muat() })
watch(() => route.query.tahap, (q) => { if (typeof q === 'string' && q !== tahap.value && ['isi', 'verifikasi', 'validasi', 'revisi'].includes(q)) tahap.value = q as Tahap })
onMounted(() => { muat(); jeda = setInterval(() => muat(true), 30_000) })
onBeforeUnmount(() => clearInterval(jeda))

const KOSONG: Record<Tahap, string> = {
  isi: 'Tidak ada order yang menunggu hasil.',
  verifikasi: 'Tidak ada hasil yang menunggu verifikasi.',
  validasi: 'Tidak ada hasil yang menunggu validasi.',
  revisi: 'Semua koreksi hasil sudah disampaikan ke pengirim.',
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Hasil</h1>
      <p>Nilai kritis yang terlambat dilapor paling atas, lalu nilai kritis lain dan CITO. Diperbarui tiap 30 detik.</p>
    </header>
    <NTabs v-model:value="tahap" type="line" animated>
      <NTab name="isi">Perlu diisi</NTab>
      <NTab name="verifikasi">Perlu verifikasi</NTab>
      <NTab name="validasi">Perlu validasi</NTab>
      <NTab name="revisi">Revisi belum disampaikan</NTab>
    </NTabs>
    <!-- Status WhatsApp ke Dokter PK. Di balik flag yang sama dengan alarm nilai kritis sampai backend siap. -->
    <template v-if="PendingValidationList && tahap === 'validasi'">
      <component :is="PendingValidationList" />
      <h2 class="judul-bagian">Order menunggu validasi</h2>
    </template>
    <p v-if="galat" class="galat">{{ galat }}</p>
    <template v-else-if="tahap === 'revisi'">
      <p v-if="dimuat && !revisi.length" class="redup">{{ KOSONG.revisi }}</p>
      <table v-else-if="revisi.length" class="panel tabel revisi">
        <thead><tr><th>No. lab</th><th>Pasien</th><th>Pemeriksaan</th><th>Nilai lama → baru</th><th>Alasan</th><th>Pengirim</th><th>Dikoreksi</th><th></th></tr></thead>
        <tbody>
          <tr v-for="r in revisi" :key="r.id">
            <td class="kode">{{ r.no_lab }}</td>
            <td><strong>{{ r.pasien_nama }}</strong></td>
            <td>{{ r.nama }}</td>
            <td><s class="redup">{{ r.nilai_lama }}</s> → <strong>{{ r.nilai_baru }}</strong></td>
            <td>{{ r.alasan }}</td>
            <td>{{ r.dokter_pengirim ?? '–' }}<span v-if="r.unit" class="redup"> · {{ r.unit }}</span></td>
            <td>{{ tanggalJam(r.dikoreksi_at) }}<br /><span class="redup">{{ r.dikoreksi_oleh }}</span></td>
            <td><NButton size="small" @click.stop="sampaikan = { r, disampaikan_ke: r.dokter_pengirim ?? '', via: 'TELEPON', keterangan: '' }">Catat tersampaikan</NButton></td>
          </tr>
        </tbody>
      </table>
    </template>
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
            <span v-if="o.kritis_belum_lapor" class="flag flag-LL" :class="{ telat: o.kritis_terlambat }">Kritis belum dilapor<template
              v-if="o.kritis_menit !== null">, {{ o.kritis_menit }} menit</template></span>
            <span v-else-if="o.ada_kritis" class="redup">Ada nilai kritis (sudah dilapor)</span>
          </td>
        </tr>
      </tbody>
    </table>
    <NModal :show="!!sampaikan" preset="card" title="Catat koreksi tersampaikan" style="width: min(480px, 96vw)" @update:show="(v: boolean) => { if (!v) sampaikan = null }">
      <template v-if="sampaikan">
        <p>{{ sampaikan.r.nama }} {{ sampaikan.r.no_lab }} ({{ sampaikan.r.pasien_nama }}): {{ sampaikan.r.nilai_lama }} → <strong>{{ sampaikan.r.nilai_baru }}</strong></p>
        <NForm @submit.prevent="simpanSampaikan">
          <NFormItem label="Disampaikan kepada" required><NInput v-model:value="sampaikan.disampaikan_ke" placeholder="Nama dokter atau petugas ruangan" /></NFormItem>
          <NFormItem label="Cara"><NSelect v-model:value="sampaikan.via" :options="VIA" /></NFormItem>
          <NFormItem label="Keterangan"><NInput v-model:value="sampaikan.keterangan" placeholder="Opsional" /></NFormItem>
          <p v-if="galatSampaikan" class="galat" role="alert">{{ galatSampaikan }}</p>
          <div class="tombol"><NButton @click="sampaikan = null">Batal</NButton>
            <NButton type="primary" attr-type="submit" :disabled="!sampaikan.disampaikan_ke.trim()">Simpan</NButton></div>
        </NForm>
      </template>
    </NModal>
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
.telat { background: var(--critical); color: #fff; padding: 0.1rem 0.4rem; border-radius: 3px; }
.revisi tbody tr { cursor: default; }
.judul-bagian { margin: 1.4rem 0 0; font-size: 1.05rem; }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; }
</style>
