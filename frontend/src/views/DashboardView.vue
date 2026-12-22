<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { get } from '@/api/client'
import type { Peran } from '@/api/tipe'
import PasienBelumSelesai from '@/components/PasienBelumSelesai.vue'
import { tanggal } from '@/lib/format'
import { NAMA_PERAN, peranBoleh } from '@/lib/peran'
import { useSesi } from '@/stores/sesi'

interface Dashboard {
  tanggal: string
  order: { total: number; cito: number; batal: number }
  antrean: { sampling: number; penerimaan: number; isi: number; verifikasi: number; validasi: number }
  kritis: { belum_lapor: number; terlambat: number; batas_menit: number }
  revisi_belum_disampaikan: number
  tat: { jumlah: number; median_menit: number | null }
  qc: { material: number; diterima: number; peringatan: number; ditolak: number; belum: number }
  alat: { id: number; nama: string; status_koneksi: string | null; hidup: boolean; perlu_tindakan: number }[]
  layanan_alat_mati: boolean
  tolak: number
}

/**
 * Halaman awal semua petugas yang menangani pasien. Bagian atas: pasien yang belum selesai untuk serah terima shift.
 * Ringkasan lab (antrean, kritis, QC, alat) hanya untuk peran lab, sama dengan izin endpoint /laporan/dashboard.
 */
const LAB: Peran[] = ['ADMIN', 'ANALIS', 'DOKTER_PK']
const sesi = useSesi()
const peran = computed<Peran>(() => sesi.pengguna?.peran ?? 'KASIR')
const lab = computed(() => peranBoleh(peran.value, LAB))
const d = ref<Dashboard | null>(null)
const galat = ref('')
let jeda: ReturnType<typeof setInterval>

async function muat(latar = false) {
  try {
    d.value = await get<Dashboard>('/laporan/dashboard', { latar })
    galat.value = ''
  } catch (e) {
    galat.value = (e as Error).message
  }
}
onMounted(() => {
  if (!lab.value) return
  muat()
  jeda = setInterval(() => muat(true), 60_000)
})
onBeforeUnmount(() => clearInterval(jeda))

const ANTREAN = [
  { kunci: 'sampling', label: 'Menunggu sampling', rute: { name: 'sampling' } },
  { kunci: 'penerimaan', label: 'Tabung diambil, belum diterima lab', rute: { name: 'penerimaan' } },
  { kunci: 'isi', label: 'Order menunggu isi hasil', rute: { name: 'hasil', query: { tahap: 'isi' } } },
  { kunci: 'verifikasi', label: 'Order menunggu verifikasi', rute: { name: 'hasil', query: { tahap: 'verifikasi' } } },
  { kunci: 'validasi', label: 'Order menunggu validasi dokter', rute: { name: 'hasil', query: { tahap: 'validasi' } } },
] as const
const NAMA_KONEKSI: Record<string, string> = { TERHUBUNG: 'Terhubung', MENUNGGU: 'Menunggu alat', TERPUTUS: 'Terputus', MATI: 'Mati' }
const menit = (m: number | null) => (m === null ? '-' : m < 60 ? `${m} menit` : `${Math.floor(m / 60)} j ${m % 60} m`)
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Dashboard</h1>
      <p>{{ sesi.pengguna?.nama }}, {{ NAMA_PERAN[peran] }}. Periksa yang belum selesai sebelum melanjutkan shift.</p>
    </header>
    <PasienBelumSelesai :peran="peran" />
    <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
    <template v-if="lab && d">
      <h2 class="judul-lab">Keadaan lab hari ini, {{ tanggal(d.tanggal) }}</h2>
      <div class="angka">
        <section class="panel kotak">
          <p class="label">Order hari ini</p>
          <p class="besar">{{ d.order.total }}</p>
          <p class="redup">{{ d.order.cito }} CITO<template v-if="d.order.batal">, {{ d.order.batal }} batal</template></p>
        </section>
        <section class="panel kotak" :class="{ bahaya: d.kritis.belum_lapor }">
          <p class="label">Nilai kritis belum dilaporkan</p>
          <p class="besar">{{ d.kritis.belum_lapor }}</p>
          <p :class="d.kritis.terlambat ? 'teks-bahaya' : 'redup'">
            {{ d.kritis.terlambat ? `${d.kritis.terlambat} lewat ${d.kritis.batas_menit} menit` : `batas lapor ${d.kritis.batas_menit} menit` }}</p>
        </section>
        <section class="panel kotak">
          <p class="label">TAT median hari ini</p>
          <p class="besar">{{ menit(d.tat.median_menit) }}</p>
          <p class="redup">dari diterima lab sampai divalidasi, {{ d.tat.jumlah }} pemeriksaan</p>
        </section>
        <section class="panel kotak" :class="{ bahaya: d.qc.ditolak, waspada: !d.qc.ditolak && d.qc.belum }">
          <p class="label">QC hari ini</p>
          <p class="besar">{{ d.qc.diterima + d.qc.peringatan }} / {{ d.qc.material }}</p>
          <p class="redup">lulus<template v-if="d.qc.ditolak">, <span class="teks-bahaya">{{ d.qc.ditolak }} ditolak</span></template>
            <template v-if="d.qc.belum">, {{ d.qc.belum }} belum diinput</template></p>
        </section>
      </div>

      <div class="dua">
        <section class="panel blok">
          <h2>Antrean kerja</h2>
          <ul class="antrean">
            <li v-for="a in ANTREAN" :key="a.kunci">
              <RouterLink :to="a.rute">{{ a.label }}</RouterLink>
              <strong :class="{ nol: !d.antrean[a.kunci] }">{{ d.antrean[a.kunci] }}</strong>
            </li>
            <li>
              <RouterLink :to="{ name: 'hasil', query: { tahap: 'revisi' } }">Revisi hasil belum disampaikan ke pengirim</RouterLink>
              <strong :class="{ nol: !d.revisi_belum_disampaikan }">{{ d.revisi_belum_disampaikan }}</strong>
            </li>
            <li>
              <RouterLink :to="{ name: 'order' }">Tabung ditolak (kemarin dan hari ini)</RouterLink>
              <strong :class="{ nol: !d.tolak }">{{ d.tolak }}</strong>
            </li>
          </ul>
        </section>
        <section class="panel blok">
          <h2>Alat lab</h2>
          <p v-if="d.layanan_alat_mati" class="teks-bahaya">Layanan interfacing alat tidak berjalan. Hasil alat tidak masuk sampai layanan dinyalakan.</p>
          <p v-if="!d.alat.length" class="redup">Belum ada alat aktif.</p>
          <table v-else class="tabel">
            <thead><tr><th>Alat</th><th>Sambungan</th><th class="kanan">Pesan perlu tindakan</th></tr></thead>
            <tbody>
              <tr v-for="a in d.alat" :key="a.id">
                <td><RouterLink :to="{ name: 'alat' }">{{ a.nama }}</RouterLink></td>
                <td :class="{ 'teks-bahaya': !a.hidup || a.status_koneksi === 'TERPUTUS' }">
                  {{ a.hidup ? (NAMA_KONEKSI[a.status_koneksi ?? ''] ?? a.status_koneksi ?? '-') : 'Layanan mati' }}</td>
                <td class="kanan" :class="{ 'teks-bahaya': a.perlu_tindakan }">{{ a.perlu_tindakan }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.judul-lab { margin: 1.4rem 0 0.7rem; }
.angka { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1rem; }
.kotak { padding: 0.9rem 1.1rem; border-top: 4px solid var(--rule); }
.kotak.bahaya { border-top-color: var(--critical); }
.kotak.waspada { border-top-color: var(--warning); }
.kotak p { margin: 0; }
.label { font-weight: 700; color: var(--ink-2); font-size: 0.9rem; }
.besar { font-size: 2.1rem; font-weight: 900; line-height: 1.2; margin: 0.2rem 0 !important; font-variant-numeric: tabular-nums; }
.teks-bahaya { color: var(--critical); font-weight: 700; }
.dua { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.blok { padding: 0.9rem 1.1rem; }
.blok h2 { margin-bottom: 0.6rem; }
.antrean { list-style: none; padding: 0; margin: 0; }
.antrean li { display: flex; justify-content: space-between; align-items: baseline; padding: 0.45rem 0; border-bottom: 1px solid var(--rule-2); }
.antrean strong { font-size: 1.15rem; font-variant-numeric: tabular-nums; }
.antrean .nol { color: var(--ink-3); font-weight: 400; }
.tabel { width: 100%; border-collapse: collapse; }
.tabel th { text-align: left; font-weight: 700; color: var(--ink-2); border-bottom: 1px solid var(--rule); padding: 0.35rem 0.4rem; font-size: 0.88rem; }
.tabel td { padding: 0.4rem; border-bottom: 1px solid var(--rule-2); }
.tabel .kanan { text-align: right; }
.galat { color: var(--critical); }
</style>
