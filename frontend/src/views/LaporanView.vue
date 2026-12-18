<script setup lang="ts">
import { computed, ref } from 'vue'
import { NButton, NTabPane, NTabs, useMessage } from 'naive-ui'
import { get } from '@/api/client'
import { tanggal } from '@/lib/format'
import IsianTanggal from '@/components/IsianTanggal.vue'

interface BarisTat { kode: string; nama: string; target_menit: number | null; jumlah: number; median_menit: number
  p90_menit: number; terlama_menit: number; dalam_target: number | null; persen_dalam_target: number | null }
interface Manajemen {
  ringkasan: { order: number; pasien: number; pemeriksaan: number }
  volume: { kode: string; nama: string; jumlah: number }[]
  per_bulan: { bulan: string; order: number; pemeriksaan: number }[]
  penolakan: { tabung: number; ditolak: number; persen: number; alasan: { alasan: string; jumlah: number }[] }
  kritis: { jumlah: number; dilaporkan: number; tepat_waktu: number; batas_menit: number; median_menit_lapor: number | null }
}

const pesan = useMessage()
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const hariIni = iso(new Date())
const dari = ref(hariIni.slice(0, 8) + '01')
const sampai = ref(hariIni)
const tab = ref<'tat' | 'manajemen'>('tat')
const tat = ref<BarisTat[] | null>(null)
const mnj = ref<Manajemen | null>(null)
const memuat = ref(false)
const periode = computed(() => `${tanggal(dari.value)} sampai ${tanggal(sampai.value)}`)

async function tampilkan() {
  memuat.value = true
  const q = `dari=${dari.value}&sampai=${sampai.value}`
  try {
    if (tab.value === 'tat') tat.value = await get<BarisTat[]>(`/laporan/tat?${q}`)
    else mnj.value = await get<Manajemen>(`/laporan/manajemen?${q}`)
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    memuat.value = false
  }
}

const NAMA_ALASAN: Record<string, string> = {
  HEMOLISIS: 'Hemolisis', LIPEMIK: 'Lipemik', VOLUME_KURANG: 'Volume kurang', LABEL_SALAH: 'Label salah',
  LEWAT_STABILITAS: 'Lewat batas stabilitas',
}
const namaAlasan = (a: string) => NAMA_ALASAN[a] ?? a.replace(/^LAINNYA: /, 'Lainnya: ')
const menit = (m: number | null) => (m === null ? '-' : m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} j ${m % 60} mnt`)
// Satu angka desimal, sama dengan persen penolakan dari server, supaya kotak ringkasan dan tabel tidak berbeda.
const persen = (a: number, b: number) => (b ? `${Math.round((a * 1000) / b) / 10}%` : '-')
const cetak = () => window.print()
const namaBulan = (b: string) => new Date(`${b}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Laporan</h1>
      <p>Indikator mutu dan laporan manajemen laboratorium untuk periode yang dipilih.</p>
    </header>
    <section class="panel blok saring">
      <label><span>Dari</span><IsianTanggal v-model="dari" :maks="sampai" /></label>
      <label><span>Sampai</span><IsianTanggal v-model="sampai" :maks="hariIni" /></label>
      <NButton type="primary" :loading="memuat" @click="tampilkan">Tampilkan</NButton>
      <NButton :disabled="tab === 'tat' ? !tat : !mnj" @click="cetak">Cetak atau simpan PDF</NButton>
    </section>

    <NTabs v-model:value="tab" type="line" @update:value="tampilkan">
      <NTabPane name="tat" tab="Turnaround time (TAT)">
        <section class="panel blok cetak">
          <h2>TAT per pemeriksaan, {{ periode }}</h2>
          <p class="redup">Diukur dari tabung diterima di lab sampai seluruh hasil pemeriksaan itu divalidasi dokter. Target diisi
            di master Pemeriksaan. Pemeriksaan yang belum selesai divalidasi tidak dihitung.</p>
          <p v-if="!tat" class="redup">Pilih periode lalu tekan Tampilkan.</p>
          <p v-else-if="!tat.length" class="redup">Belum ada pemeriksaan yang selesai divalidasi pada periode ini.</p>
          <table v-else class="tabel">
            <thead><tr><th>Pemeriksaan</th><th class="kanan">Jumlah</th><th class="kanan">Target</th><th class="kanan">Median</th>
              <th class="kanan">90% selesai dalam</th><th class="kanan">Terlama</th><th class="kanan">Sesuai target</th></tr></thead>
            <tbody>
              <tr v-for="x in tat" :key="x.kode">
                <td><strong>{{ x.nama }}</strong> <span class="redup kode">{{ x.kode }}</span></td>
                <td class="kanan">{{ x.jumlah }}</td>
                <td class="kanan">{{ x.target_menit ? menit(x.target_menit) : 'belum diisi' }}</td>
                <td class="kanan">{{ menit(x.median_menit) }}</td>
                <td class="kanan">{{ menit(x.p90_menit) }}</td>
                <td class="kanan">{{ menit(x.terlama_menit) }}</td>
                <td class="kanan" :class="{ kurang: x.persen_dalam_target !== null && x.persen_dalam_target < 90 }">
                  {{ x.persen_dalam_target === null ? '-' : `${x.persen_dalam_target}% (${x.dalam_target}/${x.jumlah})` }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </NTabPane>
      <NTabPane name="manajemen" tab="Laporan manajemen">
        <p v-if="!mnj" class="redup">Pilih periode lalu tekan Tampilkan.</p>
        <div v-else class="cetak">
          <h2 class="judul-cetak">Laporan manajemen laboratorium, {{ periode }}</h2>
          <div class="angka">
            <section class="panel kotak"><p class="label">Order</p><p class="besar">{{ mnj.ringkasan.order }}</p></section>
            <section class="panel kotak"><p class="label">Pasien</p><p class="besar">{{ mnj.ringkasan.pasien }}</p></section>
            <section class="panel kotak"><p class="label">Pemeriksaan dipesan</p><p class="besar">{{ mnj.ringkasan.pemeriksaan }}</p></section>
            <section class="panel kotak"><p class="label">Sampel ditolak</p><p class="besar">{{ mnj.penolakan.persen }}%</p>
              <p class="redup">{{ mnj.penolakan.ditolak }} dari {{ mnj.penolakan.tabung }} tabung</p></section>
          </div>
          <div class="dua">
            <section class="panel blok">
              <h2>Volume per pemeriksaan</h2>
              <p v-if="!mnj.volume.length" class="redup">Tidak ada order.</p>
              <table v-else class="tabel">
                <thead><tr><th>Pemeriksaan</th><th class="kanan">Jumlah</th></tr></thead>
                <tbody><tr v-for="v in mnj.volume" :key="v.kode"><td>{{ v.nama }} <span class="redup kode">{{ v.kode }}</span></td>
                  <td class="kanan">{{ v.jumlah }}</td></tr></tbody>
              </table>
            </section>
            <div>
              <section class="panel blok">
                <h2>Per bulan</h2>
                <table class="tabel">
                  <thead><tr><th>Bulan</th><th class="kanan">Order</th><th class="kanan">Pemeriksaan</th></tr></thead>
                  <tbody><tr v-for="b in mnj.per_bulan" :key="b.bulan"><td>{{ namaBulan(b.bulan) }}</td>
                    <td class="kanan">{{ b.order }}</td><td class="kanan">{{ b.pemeriksaan }}</td></tr></tbody>
                </table>
              </section>
              <section class="panel blok">
                <h2>Penolakan sampel per alasan</h2>
                <p v-if="!mnj.penolakan.alasan.length" class="redup">Tidak ada sampel yang ditolak.</p>
                <table v-else class="tabel">
                  <thead><tr><th>Alasan</th><th class="kanan">Tabung</th><th class="kanan">Dari semua tabung</th></tr></thead>
                  <tbody><tr v-for="a in mnj.penolakan.alasan" :key="a.alasan"><td>{{ namaAlasan(a.alasan) }}</td>
                    <td class="kanan">{{ a.jumlah }}</td><td class="kanan">{{ persen(a.jumlah, mnj.penolakan.tabung) }}</td></tr></tbody>
                </table>
              </section>
              <section class="panel blok">
                <h2>Nilai kritis</h2>
                <dl>
                  <dt>Hasil kritis</dt><dd>{{ mnj.kritis.jumlah }}</dd>
                  <dt>Sudah dilaporkan</dt><dd>{{ mnj.kritis.dilaporkan }} ({{ persen(mnj.kritis.dilaporkan, mnj.kritis.jumlah) }})</dd>
                  <dt>Dilaporkan dalam {{ mnj.kritis.batas_menit }} menit</dt>
                  <dd>{{ mnj.kritis.tepat_waktu }} ({{ persen(mnj.kritis.tepat_waktu, mnj.kritis.jumlah) }})</dd>
                  <dt>Median waktu lapor</dt><dd>{{ menit(mnj.kritis.median_menit_lapor) }}</dd>
                </dl>
              </section>
            </div>
          </div>
        </div>
      </NTabPane>
    </NTabs>
  </div>
</template>

<style scoped>
.blok { padding: 0.9rem 1.1rem; margin-bottom: 1rem; }
.blok h2 { margin-bottom: 0.5rem; }
.saring { display: flex; align-items: flex-end; gap: 0.8rem; }
.saring label span { display: block; font-weight: 700; font-size: 0.88rem; margin-bottom: 0.25rem; }
.angka { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1rem; }
.kotak { padding: 0.8rem 1rem; }
.kotak p { margin: 0; }
.label { font-weight: 700; color: var(--ink-2); font-size: 0.9rem; }
.besar { font-size: 1.9rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.dua { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; align-items: start; }
.tabel { width: 100%; border-collapse: collapse; }
.tabel th { text-align: left; font-weight: 700; color: var(--ink-2); border-bottom: 1px solid var(--rule); padding: 0.35rem 0.4rem; font-size: 0.88rem; }
.tabel td { padding: 0.4rem; border-bottom: 1px solid var(--rule-2); font-variant-numeric: tabular-nums; }
.tabel .kanan { text-align: right; }
.kurang { color: var(--critical); font-weight: 700; }
dl { display: grid; grid-template-columns: 1fr auto; gap: 0.3rem 0.8rem; margin: 0; }
dt { color: var(--ink-2); }
dd { margin: 0; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
.judul-cetak { display: none; }
@media print {
  .kepala-halaman, .saring, :deep(.n-tabs-nav) { display: none !important; }
  .judul-cetak { display: block; margin-bottom: 0.6rem; }
}
</style>
