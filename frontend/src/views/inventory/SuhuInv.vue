<script setup lang="ts">
import IsianTanggal from '@/components/IsianTanggal.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { NButton, NInput, NInputNumber, NModal, NSelect, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { SuhuHarian } from '@/api/inventory'
import { NAMA_SESI } from '@/api/inventory'
import { jumlah, tanggal } from '@/lib/format'
import { bulanIni, hariIni } from './opsi'

const pesan = useMessage()
const tgl = ref(hariIni())
const data = ref<SuhuHarian | null>(null)
const SESI = ['PAGI', 'SIANG', 'SORE', 'MALAM']

async function muat() {
  try { data.value = await get<SuhuHarian>(`/inventory/suhu?tanggal=${tgl.value}`) } catch (e) { pesan.error((e as Error).message) }
}
watch(tgl, muat)
onMounted(muat)

type Lok = SuhuHarian['lokasi'][number]
const isian = ref<{ lokasi: Lok; sesi: string; suhu: number | null; kelembapan: number | null; tindakan: string } | null>(null)
function buka(l: Lok, sesi: string) {
  const ada = l.sesi[sesi]
  isian.value = { lokasi: l, sesi, suhu: ada ? Number(ada.suhu) : null, kelembapan: ada?.kelembapan != null ? Number(ada.kelembapan) : null, tindakan: ada?.tindakan ?? '' }
}
const luar = computed(() => {
  const i = isian.value
  if (!i || i.suhu === null) return false
  const lo = i.lokasi.suhu_min, hi = i.lokasi.suhu_max
  return (lo !== null && i.suhu < Number(lo)) || (hi !== null && i.suhu > Number(hi))
})
async function simpan() {
  const i = isian.value
  if (!i) return
  try {
    await post('/inventory/suhu', { lokasi_id: i.lokasi.id, tanggal: tgl.value, sesi: i.sesi, suhu: i.suhu, kelembapan: i.kelembapan, tindakan: i.tindakan.trim() || null })
    pesan.success(`Suhu ${i.lokasi.nama} sesi ${NAMA_SESI[i.sesi]!.toLowerCase()} dicatat.`)
    isian.value = null
    muat()
  } catch (e) { pesan.error((e as Error).message) }
}
const rentang = (l: { suhu_min: unknown; suhu_max: unknown }) => `${jumlah(l.suhu_min as number)} s.d. ${jumlah(l.suhu_max as number)} °C`

// Rekap bulanan untuk dicetak.
const rekapLokasi = ref<number | null>(null)
const rekapBulan = ref(bulanIni())
const opsiLokasi = computed(() => (data.value?.lokasi ?? []).map((l) => ({ label: l.nama, value: l.id })))
const cetakRekap = () => window.open(`/cetak/inventory/suhu/${rekapLokasi.value}/${rekapBulan.value}`, '_blank', 'noopener')
</script>

<template>
  <div>
    <div class="baris-alat">
      <label class="tgl"><span>Tanggal</span><IsianTanggal v-model="tgl" :maks="hariIni()" /></label>
      <p class="bantuan">Sesi wajib: pagi dan sore. Klik kotak untuk mengisi atau memperbaiki. Suhu di luar rentang wajib disertai tindakan.</p>
    </div>
    <p v-if="data && !data.lokasi.length" class="kosong">Belum ada lokasi yang wajib log suhu. Atur di Pengaturan, tab Lokasi.</p>
    <!-- T-09: kolom Lokasi minimal 9rem; kotak sesi mengikuti lebar kolomnya. Bila tetap tidak muat, tabel bergulir di sini. -->
    <div v-else-if="data" class="gulir">
      <table class="tabel kisi">
        <thead>
          <tr><th class="k-lokasi">Lokasi</th><th>Rentang</th>
            <th v-for="s in SESI" :key="s" :class="{ wajib: data.sesi_wajib.includes(s) }">{{ NAMA_SESI[s] }}<span v-if="data.sesi_wajib.includes(s)" class="redup"> (wajib)</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in data.lokasi" :key="l.id">
            <td><strong>{{ l.nama }}</strong> <span class="kode redup">{{ l.kode }}</span></td>
            <td class="redup rentang">{{ rentang(l) }}</td>
            <td v-for="s in SESI" :key="s">
              <button type="button" class="sel" :class="l.sesi[s] ? (l.sesi[s]!.luar ? 'luar' : 'ok') : data.sesi_wajib.includes(s) ? 'kosong-wajib' : 'kosong'"
                :title="l.sesi[s]?.tindakan ?? ''" @click="buka(l, s)">
                <template v-if="l.sesi[s]">
                  <strong>{{ jumlah(l.sesi[s]!.suhu) }} °C</strong>
                  <small>{{ l.sesi[s]!.jam }} · {{ l.sesi[s]!.petugas }}</small>
                </template>
                <template v-else>{{ data.sesi_wajib.includes(s) ? 'Belum diisi' : 'Isi' }}</template>
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <section class="bagian">
      <h2>Rekap bulanan (untuk akreditasi)</h2>
      <div class="kisi-form">
        <label><span>Lokasi</span><NSelect v-model:value="rekapLokasi" :options="opsiLokasi" placeholder="Pilih lokasi" /></label>
        <label class="tgl"><span>Bulan</span><IsianTanggal v-model="rekapBulan" jenis="month" :maks="bulanIni()" /></label>
        <div><NButton :disabled="!rekapLokasi" @click="cetakRekap">Cetak rekap</NButton></div>
      </div>
    </section>

    <NModal class="inv" :show="!!isian" preset="card" style="width: 480px" :title="isian ? `${isian.lokasi.nama}, ${NAMA_SESI[isian.sesi]!.toLowerCase()} ${tanggal(tgl)}` : ''"
      @update:show="(v: boolean) => { if (!v) isian = null }">
      <template v-if="isian">
        <p class="redup">Rentang {{ rentang(isian.lokasi) }}</p>
        <div class="kisi-form">
          <label><span>Suhu (°C)</span><NInputNumber v-model:value="isian.suhu" :precision="1" :step="0.1" :show-button="false" autofocus /></label>
          <label><span>Kelembapan (%, opsional)</span><NInputNumber v-model:value="isian.kelembapan" :min="0" :max="100" :show-button="false" clearable /></label>
        </div>
        <div v-if="luar" class="peringatan" role="alert">
          <strong>Di luar rentang.</strong> Tulis tindakan yang dilakukan (mis. pintu ditutup, barang dipindah, teknisi dihubungi).
          <NInput v-model:value="isian.tindakan" type="textarea" :autosize="{ minRows: 2 }" />
        </div>
        <div class="tombol-kanan">
          <NButton @click="isian = null">Batal</NButton>
          <NButton type="primary" :disabled="isian.suhu === null || (luar && isian.tindakan.trim().length < 3)" @click="simpan">Simpan</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.tgl span { display: block; font-weight: 700; font-size: 0.88rem; margin-bottom: 0.25rem; }
.tgl input { font: inherit; padding: 0.3rem 0.5rem; border: 1px solid var(--rule); border-radius: 4px; }
.baris-alat .bantuan { margin: 1.2rem 0 0; }
.kisi td { vertical-align: middle; }
.gulir { overflow-x: auto; position: relative; }
.k-lokasi { min-width: 9rem; }
.rentang, .kode { white-space: nowrap; }
.sel {
  font: inherit; width: 100%; min-width: 0; min-height: 48px; border-radius: 4px; cursor: pointer; text-align: left;
  padding: 0.3rem 0.55rem; display: flex; flex-direction: column; justify-content: center; border: 1px solid var(--rule); background: var(--surface);
}
.sel small { color: var(--ink-3); font-size: 0.78rem; }
.sel.ok { border-left: 4px solid var(--good); }
.sel.luar { border-left: 4px solid var(--critical); background: var(--critical-bg); }
.sel.luar strong { color: var(--critical); }
.sel.kosong-wajib { border-style: dashed; border-color: var(--warning); color: var(--warning-ink); background: var(--warning-bg); font-weight: 700; }
.sel.kosong { color: var(--ink-3); border-style: dashed; }
.sel:hover { border-color: var(--steel); }
.peringatan { margin-top: 0.9rem; padding: 0.6rem 0.8rem; background: var(--critical-bg); border-left: 4px solid var(--critical); display: flex; flex-direction: column; gap: 0.5rem; }
</style>
