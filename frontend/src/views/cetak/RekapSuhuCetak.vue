<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { get } from '@/api/client'
import type { RekapSuhu } from '@/api/inventory'
import { jumlah, tanggal } from '@/lib/format'
import KertasA4 from './KertasA4.vue'

const props = defineProps<{ lokasi: string; bulan: string }>()
const r = ref<RekapSuhu | null>(null)
const galat = ref('')
onMounted(async () => {
  try { r.value = await get<RekapSuhu>(`/inventory/suhu/rekap?lokasi_id=${props.lokasi}&bulan=${props.bulan}`) } catch (e) { galat.value = (e as Error).message }
})
const SESI = ['PAGI', 'SIANG', 'SORE', 'MALAM']
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const namaBulan = (b: string) => `${BULAN[Number(b.slice(5, 7)) - 1]} ${b.slice(0, 4)}`
</script>

<template>
  <KertasA4 :judul="r ? `Rekap log suhu ${r.lokasi.nama}, ${namaBulan(r.bulan)}` : 'Rekap log suhu'" :siap="!!r" :galat="galat" lanskap>
    <template v-if="r">
      <p class="ket">Rentang suhu {{ jumlah(r.lokasi.suhu_min) }} s.d. {{ jumlah(r.lokasi.suhu_max) }} °C. Tercatat {{ r.terisi }} dari {{ r.wajib }} pencatatan wajib
        (pagi dan sore), {{ r.di_luar_rentang }} di luar rentang. Nilai bertanda * di luar rentang; tindakan tercantum di kolom keterangan.</p>
      <table class="dok rekap">
        <thead>
          <tr><th rowspan="2">Tanggal</th><th v-for="s in SESI" :key="s" colspan="2" class="tengah">{{ s.charAt(0) + s.slice(1).toLowerCase() }}</th><th rowspan="2">Keterangan / tindakan</th></tr>
          <tr><template v-for="s in SESI" :key="s"><th class="angka">°C</th><th>Jam, petugas</th></template></tr>
        </thead>
        <tbody>
          <tr v-for="h in r.hari" :key="h.tanggal">
            <td>{{ tanggal(h.tanggal) }}</td>
            <template v-for="s in SESI" :key="s">
              <td class="angka" :class="{ luar: h.sesi[s]?.luar }">{{ h.sesi[s] ? `${jumlah(h.sesi[s]!.suhu)}${h.sesi[s]!.luar ? '*' : ''}` : '' }}</td>
              <td class="kecil">{{ h.sesi[s] ? `${h.sesi[s]!.jam} ${h.sesi[s]!.petugas}` : '' }}</td>
            </template>
            <td class="kecil">{{ SESI.map((s) => h.sesi[s]?.tindakan ? `${s.toLowerCase()}: ${h.sesi[s]!.tindakan}` : '').filter(Boolean).join('; ') }}</td>
          </tr>
        </tbody>
      </table>
      <div class="ttd">
        <div><p>Diperiksa oleh</p><p class="nama">&nbsp;</p></div>
        <div><p>Penanggung jawab laboratorium</p><p class="nama">&nbsp;</p></div>
      </div>
    </template>
  </KertasA4>
</template>

<style>
@page { size: A4 landscape; margin: 10mm; }
</style>

<style scoped>
.ket { margin: 0 0 3mm; }
.rekap { font-size: 8.5pt; }
.rekap td { padding: 0.5mm 1.2mm !important; }
.tengah { text-align: center !important; }
.luar { font-weight: 900; }
</style>
