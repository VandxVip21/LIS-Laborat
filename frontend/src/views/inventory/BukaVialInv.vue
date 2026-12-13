<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { NButton, NInputNumber, NSelect, useDialog, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { Batch, Vial } from '@/api/inventory'
import { jumlah, tanggal, tanggalJam } from '@/lib/format'
import KolomScan from '@/components/KolomScan.vue'
import { useAcuan } from './opsi'

const pesan = useMessage()
const dialog = useDialog()
const acuan = useAcuan()
const calon = ref<Batch | null>(null)
const alatId = ref<number | null>(null)
const qtyAwal = ref<number | null>(null)
const galat = ref('')
const sibuk = ref(false)
const vial = ref<Vial[]>([])

async function muat() { vial.value = await get<Vial[]>('/inventory/buka') }
onMounted(() => { acuan.muat('alat'); muat() })

async function scan(kode: string) {
  galat.value = ''
  sibuk.value = true
  try {
    calon.value = await get<Batch>(`/inventory/batch/${encodeURIComponent(kode.trim())}`)
    alatId.value = calon.value.alat_id ?? null
    qtyAwal.value = null
  } catch (e) {
    calon.value = null
    galat.value = (e as Error).message
  } finally {
    sibuk.value = false
  }
}

async function buka() {
  if (!calon.value) return
  try {
    const v = await post<Vial>('/inventory/buka', { batch: calon.value.kode, alat_id: alatId.value, qty_awal: qtyAwal.value })
    pesan.success(`${v.barang} dibuka. Pakai sampai ${tanggal(v.tgl_kadaluarsa_buka)}.`)
    calon.value = null
    await muat()
    cetak(v)
  } catch (e) {
    galat.value = (e as Error).message
  }
}

function cetak(v: Vial) {
  window.open(`/cetak/inventory/vial/${v.id}`, '_blank', 'noopener')
  post(`/inventory/buka/${v.id}/label`).then(muat).catch(() => {})
}

function habis(v: Vial) {
  dialog.warning({
    title: 'Tandai vial habis',
    content: `${v.barang} lot ${v.no_lot} yang dibuka ${tanggal(v.tgl_buka)} sudah habis dipakai?`,
    positiveText: 'Ya, habis', negativeText: 'Batal',
    onPositiveClick: async () => {
      try { await post(`/inventory/buka/${v.id}/habis`); pesan.success('Vial ditandai habis.'); muat() } catch (e) { pesan.error((e as Error).message) }
    },
  })
}
</script>

<template>
  <div>
    <div class="dua">
      <section>
        <h2>Buka vial atau botol baru</h2>
        <p class="bantuan">Scan label batch di botol. Kedaluwarsa setelah dibuka dihitung otomatis: yang lebih dulu antara ED lot dan tanggal buka ditambah masa stabil.</p>
        <KolomScan label="Scan label batch" :sibuk="sibuk" @scan="scan" />
        <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
        <div v-if="calon" class="calon">
          <dl>
            <dt>Barang</dt><dd>{{ calon.barang }}</dd>
            <dt>Lot / ED</dt><dd><span class="kode">{{ calon.no_lot }}</span> · {{ tanggal(calon.tgl_expired) }}</dd>
            <dt>Lokasi</dt><dd>{{ calon.lokasi }}, sisa {{ jumlah(calon.qty) }} {{ calon.satuan }}</dd>
            <dt>Stabil setelah dibuka</dt><dd>{{ calon.stabilitas_buka_hari ? `${calon.stabilitas_buka_hari} hari` : 'ikut ED lot' }}</dd>
          </dl>
          <div class="kisi-form">
            <label><span>Dipasang di alat</span><NSelect v-model:value="alatId" :options="acuan.opsiAlat()" clearable placeholder="Tidak terpasang di alat" /></label>
            <label><span>Isi awal ({{ calon.satuan }}, opsional)</span><NInputNumber v-model:value="qtyAwal" :min="0" :show-button="false" clearable /></label>
          </div>
          <div class="tombol-kanan">
            <NButton @click="calon = null">Batal</NButton>
            <NButton type="primary" @click="buka">Catat dibuka dan cetak label</NButton>
          </div>
        </div>
      </section>
    </div>

    <section class="bagian">
      <h2>Vial terbuka ({{ vial.length }})</h2>
      <p v-if="!vial.length" class="kosong">Belum ada vial yang dicatat terbuka.</p>
      <table v-else class="tabel">
        <thead><tr><th>Barang</th><th>Lot</th><th>Dibuka</th><th>Pakai sampai</th><th>Alat</th><th>Oleh</th><th /></tr></thead>
        <tbody>
          <tr v-for="v in vial" :key="v.id">
            <td>{{ v.barang }}</td><td class="kode">{{ v.no_lot }}</td><td>{{ tanggalJam(v.tgl_buka) }}</td>
            <td><span class="status" :class="v.sisa_hari < 0 ? 'kritis' : v.sisa_hari <= 3 ? 'waspada' : 'baik'">
              {{ tanggal(v.tgl_kadaluarsa_buka) }} ({{ v.sisa_hari < 0 ? 'lewat' : v.sisa_hari === 0 ? 'hari ini' : `${v.sisa_hari} hari` }})</span></td>
            <td>{{ v.alat ?? '–' }}</td><td>{{ v.dibuka_oleh }}</td>
            <td class="aksi">
              <NButton size="tiny" quaternary @click="cetak(v)">{{ v.label_dicetak ? 'Cetak ulang label' : 'Cetak label' }}</NButton>
              <NButton size="tiny" quaternary @click="habis(v)">Habis</NButton>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</template>

<style scoped>
.dua { max-width: 760px; }
.calon { margin-top: 1rem; border: 1px solid var(--rule); border-left: 4px solid var(--steel); border-radius: 4px; padding: 0.8rem 1rem; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1rem; margin: 0 0 0.9rem; }
dt { color: var(--ink-3); }
dd { margin: 0; font-weight: 700; }
.aksi { white-space: nowrap; text-align: right; }
</style>
