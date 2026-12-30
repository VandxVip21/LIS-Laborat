<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watchEffect } from 'vue'
import type { Peran } from '@/api/tipe'
import PasienBelumSelesai from '@/components/PasienBelumSelesai.vue'
import { peranBoleh } from '@/lib/peran'
import { useSesi } from '@/stores/sesi'
import DashboardView from '@/views/DashboardView.vue'
import AlatLab from './AlatLab.vue'
import AlurSampel from './AlurSampel.vue'
import HariIni from './HariIni.vue'
import KepalaDashboard from './KepalaDashboard.vue'
import PerluTindakan from './PerluTindakan.vue'
import { laporanDashboardDimuat } from './sinyal'
import { useDashboard } from './useDashboard'

/**
 * Halaman Dashboard baru (flag VITE_FITUR_DASHBOARD_BARU; dipilih di router/index.ts).
 *
 * Bagian, urut menurut mendesaknya: kepala halaman, "Perlu tindakan sekarang", alur sampel, lalu "Hari ini" dan Alat
 * lab berdampingan; panel "Pasien belum selesai" tetap di bawah. Hanya peran lab (izin /laporan/dashboard).
 * Petugas sampling dan kasir tetap melihat dashboard lama (keputusan 3, 24-12-2026).
 */
const LAB: Peran[] = ['ADMIN', 'ANALIS', 'DOKTER_PK']
const sesi = useSesi()
const peran = computed<Peran>(() => sesi.pengguna?.peran ?? 'KASIR')
const lab = computed(() => peranBoleh(peran.value, LAB))

const { laporan, alat, item, terakhir } = useDashboard(lab, peran)

/** Status bagian yang datanya dari /laporan/dashboard. Pembaruan di latar yang gagal tidak mengosongkan bagian. */
const status = computed<'memuat' | 'galat' | 'siap'>(() =>
  laporan.data.value ? 'siap' : laporan.isError.value ? 'galat' : 'memuat')
const pesanGalat = computed(() => (laporan.error.value as Error | null)?.message ?? '')
const muatUlang = () => { laporan.refetch() }

/** Order kemarin yang belum selesai menurut panel di bawah; dipakai selama backend belum mengirim angkanya. */
const cadanganKemarin = ref<number | null>(null)

// Isi banner eskalasi global yang sudah tampil di sini disembunyikan hanya selama datanya berhasil dimuat (sinyal.ts).
watchEffect(() => { laporanDashboardDimuat.value = lab.value && laporan.status.value === 'success' })
onBeforeUnmount(() => { laporanDashboardDimuat.value = false })
</script>

<template>
  <DashboardView v-if="!lab" />
  <div v-else class="dasbor">
    <KepalaDashboard :peran="peran" :terakhir="terakhir" />
    <PerluTindakan :item="item" :status="status" :pesan-galat="pesanGalat" :gagal-perbarui="laporan.isError.value"
      :terakhir="terakhir" @coba-lagi="muatUlang" />
    <AlurSampel :laporan="laporan.data.value ?? null" :status="status" :pesan-galat="pesanGalat" :peran="peran"
      :cadangan-kemarin="cadanganKemarin" @coba-lagi="muatUlang" />
    <div class="berdampingan">
      <HariIni :laporan="laporan.data.value ?? null" :status="status" :pesan-galat="pesanGalat" @coba-lagi="muatUlang" />
      <AlatLab :laporan="laporan.data.value ?? null" :alat-status="alat.data.value ?? null" :status="status"
        :pesan-galat="pesanGalat" :alat-gagal="alat.isError.value && !alat.data.value" @coba-lagi="muatUlang"
        @coba-lagi-status="alat.refetch()" />
    </div>
    <PasienBelumSelesai id="pasien-belum-selesai" tabindex="-1" :peran="peran" @jumlah-kemarin="cadanganKemarin = $event" />
  </div>
</template>

<style>
/* Tombol dan tautan-tombol halaman Dashboard: tinggi minimal 44px, fokus keyboard dari :focus-visible global. */
.dasbor .dasbor-tombol {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; min-height: 44px; padding: 0 1rem;
  border: 1px solid var(--steel); border-radius: 6px; background: var(--surface); color: var(--steel);
  font: inherit; font-weight: 700; text-decoration: none; white-space: nowrap; cursor: pointer;
}
.dasbor .dasbor-tombol:hover { background: var(--steel-bg); }
.dasbor .dasbor-tombol.primer { background: var(--steel); color: #fff; }
.dasbor .dasbor-tombol.primer:hover { background: #174a6d; }
.dasbor .dasbor-tombol.utama { background: var(--critical); border-color: var(--critical); color: #fff; }
.dasbor .dasbor-tombol.utama:hover { background: #a82829; }

/* "Hari ini" dan Alat lab: berdampingan di layar lebar, bertumpuk di 1024px (lebar isi ±760px). */
.dasbor .berdampingan { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; margin-bottom: 1.25rem; align-items: start; }
@media (min-width: 1280px) {
  .dasbor .berdampingan { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); }
}
.dasbor #pasien-belum-selesai:focus { outline: none; }
.dasbor #pasien-belum-selesai:focus-visible { outline: 2px solid var(--steel); outline-offset: 2px; }
</style>
