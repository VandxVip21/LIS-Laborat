<script setup lang="ts">
import IsianTanggal from '@/components/IsianTanggal.vue'
import { computed, onMounted, ref } from 'vue'
import { NButton, NInput, NInputNumber, NModal, NSelect, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { Batch, BeritaAcara } from '@/api/inventory'
import { NAMA_STATUS_BATCH } from '@/api/inventory'
import { jumlah, rupiah, tanggal } from '@/lib/format'
import { hariIni } from './opsi'

const pesan = useMessage()
const daftar = ref<BeritaAcara[]>([])
const batch = ref<Batch[]>([])

async function muat() {
  daftar.value = await get<BeritaAcara[]>('/inventory/pemusnahan')
  batch.value = (await get<{ batch: Batch[] }>('/inventory/stok')).batch.filter((b) => ['TERSEDIA', 'KARANTINA', 'KADALUARSA'].includes(b.status))
}
onMounted(muat)

/** Kandidat utama di atas: sudah kedaluwarsa, lalu karantina, lalu sisanya (mis. rusak). */
const opsiBatch = computed(() => [...batch.value]
  .sort((a, b) => Number(b.status === 'KADALUARSA' || (b.sisa_hari ?? 1) < 0) - Number(a.status === 'KADALUARSA' || (a.sisa_hari ?? 1) < 0)
    || Number(b.status === 'KARANTINA') - Number(a.status === 'KARANTINA'))
  .map((b) => ({ value: b.id, label: `${b.barang} · lot ${b.no_lot} · ${b.lokasi} · ${jumlah(b.qty)} ${b.satuan} · ${
    (b.sisa_hari ?? 1) < 0 ? 'lewat ED' : NAMA_STATUS_BATCH[b.status]!.toLowerCase()}` })))
const batchDari = (id: number | null) => batch.value.find((b) => b.id === id)

interface Baris { batch_id: number | null; qty: number | null; alasan: string }
const form = ref<{ tgl: string; saksi: string; metode: string; catatan: string; item: Baris[] } | null>(null)
function baru() {
  form.value = { tgl: hariIni(), saksi: '', metode: 'Diserahkan ke pengelola limbah B3 rumah sakit', catatan: '', item: [{ batch_id: null, qty: null, alasan: 'Kedaluwarsa' }] }
}
function isiSisa(i: Baris) {
  const b = batchDari(i.batch_id)
  if (b) { i.qty = Number(b.qty); i.alasan = (b.sisa_hari ?? 1) < 0 || b.status === 'KADALUARSA' ? 'Kedaluwarsa' : b.status === 'KARANTINA' ? 'Gagal cek penerimaan' : '' }
}
const siap = computed(() => !!form.value && form.value.saksi.trim().length >= 3 && form.value.metode.trim().length >= 3
  && form.value.item.length > 0 && form.value.item.every((i) => i.batch_id && i.qty && i.alasan.trim().length >= 3))

async function simpan() {
  if (!form.value) return
  try {
    const ba = await post<BeritaAcara>('/inventory/pemusnahan', { ...form.value, catatan: form.value.catatan.trim() || null })
    pesan.success(`Berita acara ${ba.no_berita_acara} dibuat. Stok batch dikeluarkan.`)
    form.value = null
    await muat()
    cetak(ba)
  } catch (e) { pesan.error((e as Error).message) }
}
const cetak = (ba: BeritaAcara) => window.open(`/cetak/inventory/berita-acara/${ba.id}`, '_blank', 'noopener')
const total = (ba: BeritaAcara) => ba.item.reduce((a, i) => a + Number(i.nilai), 0)
</script>

<template>
  <div>
    <div class="baris-alat">
      <h2>Berita acara pemusnahan</h2>
      <NButton class="dorong" type="primary" size="small" @click="baru">Buat berita acara</NButton>
    </div>
    <p class="bantuan atas">Reagen dan BMHP kedaluwarsa, rusak, atau gagal cek dikeluarkan dari stok lewat berita acara yang ditandatangani saksi.</p>
    <p v-if="!daftar.length" class="kosong">Belum ada pemusnahan.</p>
    <table v-else class="tabel">
      <thead><tr><th>Nomor</th><th>Tanggal</th><th>Saksi</th><th class="angka">Batch</th><th class="angka">Nilai</th><th /></tr></thead>
      <tbody>
        <tr v-for="ba in daftar" :key="ba.id">
          <td class="kode">{{ ba.no_berita_acara }}</td><td>{{ tanggal(ba.tgl) }}</td><td>{{ ba.saksi }}</td>
          <td class="angka">{{ ba.item.length }}</td><td class="angka">{{ rupiah(total(ba)) }}</td>
          <td class="aksi"><NButton size="tiny" quaternary @click="cetak(ba)">Cetak</NButton></td>
        </tr>
      </tbody>
    </table>

    <NModal class="inv" :show="!!form" preset="card" style="width: min(1000px, 96vw)" title="Berita acara pemusnahan" :mask-closable="false"
      @update:show="(v: boolean) => { if (!v) form = null }">
      <template v-if="form">
        <div class="kisi-form">
          <label><span>Tanggal</span><IsianTanggal v-model="form.tgl" :maks="hariIni()" /></label>
          <label><span>Saksi</span><NInput v-model:value="form.saksi" placeholder="Nama saksi, pisahkan dengan koma" /></label>
          <label class="lebar"><span>Metode</span><NInput v-model:value="form.metode" /></label>
          <label class="lebar"><span>Catatan (opsional)</span><NInput v-model:value="form.catatan" /></label>
        </div>
        <table class="tabel form-item">
          <thead><tr><th>Batch</th><th>Jumlah</th><th>Alasan</th><th /></tr></thead>
          <tbody>
            <tr v-for="(i, n) in form.item" :key="n">
              <td class="lebar-batch"><NSelect v-model:value="i.batch_id" :options="opsiBatch" filterable placeholder="Pilih batch" @update:value="isiSisa(i)" /></td>
              <td><div class="qty"><NInputNumber v-model:value="i.qty" :min="0" :max="Number(batchDari(i.batch_id)?.qty ?? 0) || undefined" :show-button="false" style="width: 100px" />
                <span>{{ batchDari(i.batch_id)?.satuan }}</span></div></td>
              <td><NInput v-model:value="i.alasan" /></td>
              <td><NButton size="tiny" quaternary :disabled="form.item.length === 1" @click="form.item.splice(n, 1)">Hapus</NButton></td>
            </tr>
          </tbody>
        </table>
        <NButton size="small" @click="form.item.push({ batch_id: null, qty: null, alasan: '' })">Tambah batch</NButton>
        <div class="tombol-kanan">
          <NButton @click="form = null">Batal</NButton>
          <NButton type="primary" :disabled="!siap" @click="simpan">Simpan dan cetak</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.baris-alat h2 { margin: 0; }
.atas { margin: -0.4rem 0 0.8rem; }
.aksi { text-align: right; }
.tgl { font: inherit; padding: 0.3rem 0.5rem; border: 1px solid var(--rule); border-radius: 4px; width: 100%; box-sizing: border-box; }
.lebar { grid-column: span 2; }
.form-item { margin: 1rem 0 0.6rem; }
.form-item td { vertical-align: middle; }
.lebar-batch { min-width: 420px; }
.qty { display: flex; align-items: center; gap: 0.3rem; }
.qty span { color: var(--ink-3); }
</style>
