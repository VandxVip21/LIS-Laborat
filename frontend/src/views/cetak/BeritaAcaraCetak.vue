<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { get } from '@/api/client'
import type { BeritaAcara } from '@/api/inventory'
import { jumlah, rupiah, tanggal, tanggalJam } from '@/lib/format'
import KertasA4 from './KertasA4.vue'

const props = defineProps<{ id: string }>()
const ba = ref<BeritaAcara | null>(null)
const galat = ref('')
onMounted(async () => { try { ba.value = await get<BeritaAcara>(`/inventory/pemusnahan/${props.id}`) } catch (e) { galat.value = (e as Error).message } })

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const kalimatTanggal = computed(() => {
  if (!ba.value) return ''
  const [t, m, d] = ba.value.tgl.split('-').map(Number)
  const tgl = new Date(Date.UTC(t!, m! - 1, d!))
  return `${HARI[tgl.getUTCDay()]}, ${d} ${BULAN[m! - 1]} ${t}`
})
const saksi = computed(() => (ba.value?.saksi ?? '').split(',').map((s) => s.trim()).filter(Boolean))
const total = computed(() => (ba.value?.item ?? []).reduce((a, i) => a + Number(i.nilai), 0))
</script>

<template>
  <KertasA4 judul="Berita acara pemusnahan reagen dan bahan habis pakai" :siap="!!ba" :galat="galat">
    <template v-if="ba" #default="{ kop }">
      <p class="nomor">Nomor: <strong>{{ ba.no_berita_acara }}</strong></p>
      <p>Pada hari {{ kalimatTanggal }}, kami yang bertanda tangan di bawah ini telah memusnahkan reagen dan bahan habis pakai
        laboratorium berikut karena kedaluwarsa, rusak, atau tidak memenuhi syarat mutu.</p>
      <table class="dok">
        <thead><tr><th>No</th><th>Barang</th><th>Lot</th><th>ED</th><th>Lokasi</th><th class="angka">Jumlah</th><th>Alasan</th><th class="angka">Nilai</th></tr></thead>
        <tbody>
          <tr v-for="(i, n) in ba.item" :key="n">
            <td>{{ n + 1 }}</td><td>{{ i.barang }}<div class="kecil">{{ i.batch_kode }}</div></td><td>{{ i.no_lot }}</td><td>{{ tanggal(i.tgl_expired) }}</td>
            <td>{{ i.lokasi }}</td><td class="angka">{{ jumlah(i.qty) }} {{ i.satuan }}</td><td>{{ i.alasan }}</td><td class="angka">{{ rupiah(i.nilai) }}</td>
          </tr>
          <tr><td colspan="7"><strong>Total nilai</strong></td><td class="angka"><strong>{{ rupiah(total) }}</strong></td></tr>
        </tbody>
      </table>
      <p>Metode pemusnahan: {{ ba.metode }}.<template v-if="ba.catatan"> Catatan: {{ ba.catatan }}.</template></p>
      <p>Demikian berita acara ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.</p>
      <div class="ttd">
        <div><p>Dibuat oleh</p><p class="nama">{{ ba.dibuat_oleh }}</p></div>
        <div v-for="s in saksi" :key="s"><p>Saksi</p><p class="nama">{{ s }}</p></div>
        <div><p>Mengetahui,<br />penanggung jawab laboratorium</p><p class="nama">{{ kop.lab_penanggung_jawab || ' ' }}</p></div>
      </div>
      <p class="kecil dicetak">Dicatat di LIS {{ tanggalJam(ba.created_at) }}. Stok batch di atas sudah dikeluarkan dari kartu stok.</p>
    </template>
  </KertasA4>
</template>

<style scoped>
.nomor { text-align: center; margin: -2mm 0 4mm; }
.dicetak { margin-top: 8mm; }
</style>
