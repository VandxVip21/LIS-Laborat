<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { get } from '@/api/client'
import { tanggal, tanggalJam } from '@/lib/format'

interface Isi {
  rs_nama: string; no_lab: string; tgl_order: string
  pasien: { nama: string; jk: string; tahun_lahir: number }
  hasil: { kode: string; nama: string; nilai: string | null; satuan: string | null; flag: string | null; revisi: number }[]
  validator: { nama: string; no_sip: string | null }
}
const props = defineProps<{ kode: string }>()
const data = ref<{ status: 'BERLAKU' | 'DIGANTI'; diterbitkan: string; isi: Isi } | null>(null)
const galat = ref('')

onMounted(async () => {
  try { data.value = await get(`/verifikasi/${encodeURIComponent(props.kode)}`) } catch (e) { galat.value = (e as Error).message }
})
</script>

<template>
  <main class="layar">
    <section class="kartu">
      <h1>Verifikasi lembar hasil</h1>
      <div v-if="galat" class="status palsu" role="alert">
        <strong>Tidak dikenal</strong>
        <p>{{ galat }} Jangan gunakan lembar ini; hubungi laboratorium.</p>
      </div>
      <template v-else-if="data">
        <div class="status" :class="data.status === 'BERLAKU' ? 'asli' : 'diganti'" role="status">
          <strong>{{ data.status === 'BERLAKU' ? 'Asli dan masih berlaku' : 'Asli, tetapi sudah direvisi' }}</strong>
          <p v-if="data.status === 'BERLAKU'">Isi di bawah ini sama dengan catatan laboratorium. Cocokkan dengan lembar yang Anda pegang.</p>
          <p v-else>Laboratorium sudah mengoreksi hasil ini setelah lembar tersebut dicetak. Minta lembar terbaru ke laboratorium.</p>
        </div>
        <dl class="identitas">
          <dt>Laboratorium</dt><dd>{{ data.isi.rs_nama }}</dd>
          <dt>No. lab</dt><dd>{{ data.isi.no_lab }}</dd>
          <dt>Tanggal order</dt><dd>{{ tanggal(data.isi.tgl_order) }}</dd>
          <dt>Pasien</dt><dd>{{ data.isi.pasien.nama }} ({{ data.isi.pasien.jk }}, lahir {{ data.isi.pasien.tahun_lahir }})</dd>
          <dt>Divalidasi oleh</dt><dd>{{ data.isi.validator.nama }}<template v-if="data.isi.validator.no_sip">, {{ data.isi.validator.no_sip }}</template></dd>
          <dt>Diterbitkan</dt><dd>{{ tanggalJam(data.diterbitkan) }}</dd>
        </dl>
        <table class="hasil">
          <thead><tr><th>Pemeriksaan</th><th class="angka">Hasil</th><th>Satuan</th></tr></thead>
          <tbody>
            <tr v-for="h in data.isi.hasil" :key="h.kode">
              <td>{{ h.nama }}<span v-if="h.revisi" class="redup"> (revisi ke-{{ h.revisi }})</span></td>
              <td class="angka"><strong v-if="h.flag && h.flag !== 'N'">{{ h.nilai }} <span class="flag" :class="`flag-${h.flag}`">{{ h.flag }}</span></strong><template v-else>{{ h.nilai }}</template></td>
              <td>{{ h.satuan }}</td>
            </tr>
          </tbody>
        </table>
      </template>
      <p v-else class="redup">Memeriksa…</p>
    </section>
  </main>
</template>

<style scoped>
.layar { min-height: 100vh; padding: 1.5rem 1rem; background: var(--page); display: flex; justify-content: center; }
.kartu { width: min(560px, 100%); background: var(--surface); border: 1px solid var(--rule); border-radius: 6px; padding: 1.5rem; align-self: flex-start; }
h1 { font-size: 1.4rem; margin-bottom: 1rem; }
.status { border-left: 5px solid; padding: 0.7rem 1rem; margin-bottom: 1.2rem; }
.status p { margin: 0.2rem 0 0; }
.status.asli { border-color: var(--good); background: var(--good-bg); }
.status.diganti { border-color: var(--warning); background: var(--warning-bg); }
.status.palsu { border-color: var(--critical); background: #fdecec; }
.identitas { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1rem; margin: 0 0 1rem; }
.identitas dt { color: var(--ink-2); }
.identitas dd { margin: 0; }
.hasil { width: 100%; border-collapse: collapse; }
.hasil th, .hasil td { text-align: left; padding: 0.35rem 0.4rem; border-bottom: 1px solid var(--rule); }
.hasil .angka { text-align: right; font-variant-numeric: tabular-nums; }
</style>
