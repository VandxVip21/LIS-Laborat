<script setup lang="ts">
import IsianTanggal from '@/components/IsianTanggal.vue'
import { computed, onMounted, ref } from 'vue'
import { NButton, NSelect, useMessage } from 'naive-ui'
import { get } from '@/api/client'
import type { Laporan } from '@/api/inventory'
import { kolomAngka, sel } from './laporan'
import { hariIni, useAcuan } from './opsi'

const pesan = useMessage()
const acuan = useAcuan()
const jenisList = ref<{ kode: string; nama: string }[]>([])
const jenis = ref<string | null>(null)
const awalBulan = hariIni().slice(0, 8) + '01'
const dari = ref(awalBulan)
const sampai = ref(hariIni())
const barangId = ref<number | null>(null)
const lokasiId = ref<number | null>(null)
const hasil = ref<Laporan | null>(null)
const memuat = ref(false)

onMounted(async () => {
  jenisList.value = await get('/inventory/laporan')
  jenis.value = jenisList.value[0]?.kode ?? null
  acuan.muat('barang', 'lokasi').catch(() => {})
})

const perluBarang = computed(() => jenis.value === 'kartu-stok')
const pakaiLokasi = computed(() => ['kartu-stok', 'stok-lokasi', 'mendekati-ed', 'nilai-persediaan', 'opname'].includes(jenis.value ?? ''))
const query = computed(() => {
  const q = new URLSearchParams({ dari: dari.value, sampai: sampai.value })
  if (barangId.value && perluBarang.value) q.set('barang_id', String(barangId.value))
  if (lokasiId.value && pakaiLokasi.value) q.set('lokasi_id', String(lokasiId.value))
  return q
})

async function tampilkan() {
  if (!jenis.value) return
  memuat.value = true
  try { hasil.value = await get<Laporan>(`/inventory/laporan/${jenis.value}?${query.value}`) } catch (e) { pesan.error((e as Error).message) } finally { memuat.value = false }
}
const unduh = computed(() => `/api/v1/inventory/laporan/${jenis.value}?${query.value}&format=xlsx`)
const cetak = () => window.open(`/cetak/inventory/laporan/${jenis.value}?${query.value}`, '_blank', 'noopener')
</script>

<template>
  <div>
    <div class="kisi-form">
      <label><span>Laporan</span><NSelect v-model:value="jenis" :options="jenisList.map((j) => ({ label: j.nama, value: j.kode }))" @update:value="hasil = null" /></label>
      <label><span>Dari</span><IsianTanggal v-model="dari" /></label>
      <label><span>Sampai</span><IsianTanggal v-model="sampai" :maks="hariIni()" /></label>
      <label v-if="perluBarang"><span>Barang</span><NSelect v-model:value="barangId" :options="acuan.opsiBarang()" filterable placeholder="Pilih barang" /></label>
      <label v-if="pakaiLokasi"><span>Lokasi</span><NSelect v-model:value="lokasiId" :options="acuan.opsiLokasi()" clearable placeholder="Semua lokasi" /></label>
    </div>
    <div class="tombol-kiri">
      <NButton type="primary" :loading="memuat" :disabled="!jenis || (perluBarang && !barangId)" @click="tampilkan">Tampilkan</NButton>
      <NButton tag="a" :href="unduh" :disabled="!jenis || (perluBarang && !barangId)">Unduh Excel</NButton>
      <NButton :disabled="!jenis || (perluBarang && !barangId)" @click="cetak">Cetak atau simpan PDF</NButton>
    </div>

    <section v-if="hasil" class="bagian">
      <h2>{{ hasil.judul }}</h2>
      <p v-if="!hasil.baris.length" class="kosong">Tidak ada data pada rentang ini.</p>
      <table v-else class="tabel">
        <thead><tr><th v-for="k in hasil.kolom" :key="k.key" :class="{ angka: kolomAngka(k.key) }">{{ k.label }}</th></tr></thead>
        <tbody>
          <tr v-for="(b, n) in hasil.baris" :key="n">
            <td v-for="k in hasil.kolom" :key="k.key" :class="{ angka: kolomAngka(k.key), kode: ['kode', 'lot'].includes(k.key) }">{{ sel(k.key, b[k.key]) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="hasil.catatan" class="bantuan">{{ hasil.catatan }}</p>
    </section>
  </div>
</template>

<style scoped>
.tgl { font: inherit; padding: 0.3rem 0.5rem; border: 1px solid var(--rule); border-radius: 4px; width: 100%; box-sizing: border-box; }
.tombol-kiri { display: flex; gap: 0.5rem; margin-top: 0.9rem; }
</style>
