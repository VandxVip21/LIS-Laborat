<script setup lang="ts">
import { computed } from 'vue'
import { RotateCw, ServerOff } from 'lucide-vue-next'
import type { LaporanDashboard } from '@/api/dashboard'
import type { StatusAlatBaru } from '@/api/instruments'
import LencanaStatus from '@/features/koneksi-alat/LencanaStatus.vue'
import GalatBagian from './GalatBagian.vue'
import { barisAlatLab } from './logika'

/**
 * "Alat lab": tabel alat aktif. Sambungan dibaca dengan aturan halaman Alat lab (statusDari), selalu ikon + teks.
 * Data terakhir dan keterangan dari `GET /alat/status`; bila endpoint itu gagal, status tetap dari laporan dan data
 * terakhir "Tidak diketahui". Kolom pesan perlu tindakan menggantikan butir banner eskalasi yang sama.
 */
const props = withDefaults(defineProps<{
  laporan: LaporanDashboard | null
  /** `GET /alat/status`; null = belum ada (gagal atau masih dimuat). */
  alatStatus: StatusAlatBaru[] | null
  status: 'memuat' | 'galat' | 'siap'
  pesanGalat: string
  alatGagal?: boolean
}>(), { alatGagal: false })
const emit = defineEmits<{ cobaLagi: []; cobaLagiStatus: [] }>()

const baris = computed(() => (props.laporan ? barisAlatLab(props.laporan, props.alatStatus, new Date()) : []))
</script>

<template>
  <section class="panel alat-lab" aria-labelledby="judul-alat-lab" :aria-busy="status === 'memuat' ? 'true' : 'false'">
    <header class="kepala-bagian">
      <h2 id="judul-alat-lab">Alat lab</h2>
      <RouterLink :to="{ name: 'alat' }" class="lihat-semua">Lihat semua</RouterLink>
    </header>

    <template v-if="status === 'memuat'">
      <p class="sr">Memuat data.</p>
      <div class="kerangka-muat" aria-hidden="true"><span v-for="i in 4" :key="i" /></div>
    </template>

    <GalatBagian v-else-if="status === 'galat'" :pesan="pesanGalat" @coba-lagi="emit('cobaLagi')" />

    <p v-else-if="!baris.length" class="kosong">Belum ada alat lab aktif.</p>

    <template v-else>
      <div class="gulir">
        <table class="tabel-alat">
          <caption class="sr">Sambungan alat lab aktif, data terakhir, dan pesan yang perlu ditindaklanjuti</caption>
          <thead>
            <tr>
              <th scope="col">Alat</th><th scope="col">Sambungan</th><th scope="col">Data terakhir</th>
              <th scope="col">Pesan perlu tindakan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in baris" :key="b.id" :data-alat="b.id">
              <th scope="row"><RouterLink :to="{ name: 'alat' }" class="nama-alat">{{ b.nama }}</RouterLink></th>
              <td>
                <span v-if="b.layananMati" class="lencana layanan-mati"><ServerOff :size="16" aria-hidden="true" />Layanan mati</span>
                <LencanaStatus v-else :status="b.status" />
                <span v-if="b.status === 'offline' && !b.layananMati && b.keterangan" class="ket-alat">{{ b.keterangan }}</span>
              </td>
              <td class="angka">{{ b.dataTerakhir }}</td>
              <td :data-isi-banner="b.pesan ? 'pesan_alat_perlu_tindakan' : undefined">
                <RouterLink v-if="b.pesan" :to="{ name: 'alat' }" class="pesan">{{ b.pesan }} pesan</RouterLink>
                <span v-else class="redup">Tidak ada</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="alatGagal" class="catatan-galat">
        <p>Data terakhir dan keterangan alat tidak bisa dimuat.</p>
        <button type="button" class="dasbor-tombol" @click="emit('cobaLagiStatus')"><RotateCw :size="16" aria-hidden="true" />Coba lagi</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.alat-lab { padding: 1rem 1.1rem 1.1rem; }
.kepala-bagian { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 0.5rem; }
.lihat-semua { display: inline-flex; align-items: center; min-height: 44px; font-weight: 700; color: var(--steel); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; margin: 0; }
.kosong { margin: 0; color: var(--ink-2); }

.gulir { overflow-x: auto; }
.tabel-alat { width: 100%; border-collapse: collapse; background: var(--surface); }
.tabel-alat th, .tabel-alat td { text-align: left; padding: 0.15rem 0.5rem; border-bottom: 1px solid var(--rule-2); vertical-align: middle; }
.tabel-alat thead th { padding-block: 0.4rem; font-size: 0.86rem; font-weight: 700; color: var(--ink-2); border-bottom: 1px solid var(--rule); }
.tabel-alat tbody th { font-weight: 700; }
.tabel-alat tbody tr { height: 48px; }
.nama-alat, .pesan { display: inline-flex; align-items: center; min-height: 44px; color: var(--steel); font-weight: 700; }
.pesan { color: var(--warning-ink); }
.lencana { display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 700; white-space: nowrap; }
.layanan-mati { color: var(--critical); }
.ket-alat { display: block; margin-top: 0.15rem; font-size: 0.84rem; color: var(--ink-2); }
.angka { font-variant-numeric: tabular-nums; white-space: nowrap; }

.catatan-galat { display: flex; align-items: center; gap: 0.6rem 1rem; flex-wrap: wrap; margin-top: 0.6rem; color: var(--ink-2); }
.catatan-galat p { margin: 0; }

.kerangka-muat { display: flex; flex-direction: column; gap: 0.4rem; }
.kerangka-muat span { display: block; height: 36px; border-radius: 4px; background: var(--rule-2); }
</style>
