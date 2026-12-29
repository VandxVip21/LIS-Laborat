<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { NButton, useMessage } from 'naive-ui'
import { CircleCheck, ClipboardPen, Hourglass, Siren, TriangleAlert } from 'lucide-vue-next'
import { criticalApi } from '@/api/critical'
import type { CriticalCase, CriticalReportBody, CriticalStatus } from '@/api/types'
import { KUNCI_KASUS_KRITIS, usePollingCases } from '@/hooks/usePollingCases'
import { jam } from '@/lib/format'
import { MOCK_AKTIF } from '@/mocks/aktif'
import { useAlarmKritis } from '@/stores/alarmKritis'
import { useSesi } from '@/stores/sesi'
import WaStatusBadge from '@/features/validation/lab/WaStatusBadge.vue'
import LaporDialog from './LaporDialog.vue'
import { PERAN_ALARM, PERAN_LAPOR_DARI_DAFTAR } from './flag'
import { batasKritis, durasi, NAMA_STATUS, urutkanDaftar } from './logika'

/** Semua nilai kritis hari ini dengan jejak waktunya (bahan indikator mutu). Eskalasi selalu paling atas. */
const sesi = useSesi()
const ingatan = useAlarmKritis()
const pesan = useMessage()
const queryClient = useQueryClient()
const { data, galat, memuat, segarkan } = usePollingCases()
const daftar = computed(() => urutkanDaftar(data.value))
const analis = computed(() => sesi.punyaPeran(...PERAN_ALARM))
/** Dokter PK: tanpa alarm, tetapi boleh menangani dan melapor dari daftar ini. */
const laporDariDaftar = computed(() => !analis.value && sesi.punyaPeran(...PERAN_LAPOR_DARI_DAFTAR))

const dibuka = ref<number | null>(null)
const kasusDibuka = computed(() => data.value.find((c) => c.id === dibuka.value) ?? null)
const sibukTangani = ref<number | null>(null)
const sibukSimpan = ref(false)
const galatLapor = ref('')

function perbarui(id: number, ubah: Partial<CriticalCase>) {
  queryClient.setQueryData<CriticalCase[]>(KUNCI_KASUS_KRITIS, (lama) => lama?.map((c) => (c.id === id ? { ...c, ...ubah } : c)))
}

/** Kasus baru dicatat "Tangani" dulu (waktu respons), lalu formulir dibuka. Kasus "Ditangani" langsung ke formulir. */
async function bukaLapor(c: CriticalCase) {
  galatLapor.value = ''
  if (c.status === 'new') {
    sibukTangani.value = c.id
    try {
      const { handled_at } = await criticalApi.acknowledge(c.id)
      perbarui(c.id, { status: 'handled', handled_at })
    } catch (e) {
      pesan.error(`Gagal mencatat "Tangani": ${(e as Error).message}`)
      return
    } finally {
      sibukTangani.value = null
    }
  }
  dibuka.value = c.id
}

async function simpanLapor(body: CriticalReportBody) {
  const id = dibuka.value
  if (id === null) return
  sibukSimpan.value = true
  galatLapor.value = ''
  try {
    perbarui(id, await criticalApi.report(id, body))
    dibuka.value = null
    pesan.success('Laporan nilai kritis disimpan. Kasus menunggu validasi dokter PK.')
  } catch (e) {
    galatLapor.value = `Laporan belum tersimpan: ${(e as Error).message}`
  } finally {
    sibukSimpan.value = false
  }
}

const kini = ref(Date.now())
let detak: ReturnType<typeof setInterval>
onMounted(() => { detak = setInterval(() => { kini.value = Date.now() }, 30_000) })
onBeforeUnmount(() => clearInterval(detak))

const IKON: Record<CriticalStatus, unknown> = {
  new: Siren, handled: ClipboardPen, awaiting_doctor: Hourglass, done: CircleCheck, escalated: TriangleAlert,
}
const ringkasan = computed(() => {
  const n = (s: CriticalStatus) => data.value.filter((c) => c.status === s).length
  return { total: data.value.length, terbuka: data.value.length - n('done'), eskalasi: n('escalated') }
})

/** Selisih dari hasil keluar: "+5 menit", atau "< 1 menit". */
function selisih(dari: string, sampai: string) {
  const d = durasi(dari, sampai)
  return d.startsWith('<') ? d : `+${d}`
}
/** Dari hasil keluar sampai validasi dokter; bila belum divalidasi, sampai sekarang. */
function total(c: CriticalCase) {
  return c.doctor_validated_at
    ? { teks: durasi(c.resulted_at, c.doctor_validated_at), berjalan: false }
    : { teks: durasi(c.resulted_at, kini.value), berjalan: true }
}

// Mode demo saja. Kondisi MODE dilipat saat build, jadi di produksi cabang ini (dan modul mock) dibuang.
const simulasi = import.meta.env.MODE === 'mock'
  ? async () => {
    const { simulateNewCritical } = await import('@/mocks/critical')
    simulateNewCritical()
    await segarkan()
  }
  : () => {}
</script>

<template>
  <section class="panel daftar" aria-labelledby="judul-daftar-kritis">
    <header class="kepala">
      <div>
        <h2 id="judul-daftar-kritis">Nilai kritis hari ini</h2>
        <p class="redup">
          {{ ringkasan.total }} kasus, {{ ringkasan.terbuka }} belum selesai<template v-if="ringkasan.eskalasi">,
            <strong class="teks-kritis">{{ ringkasan.eskalasi }} eskalasi</strong></template>. Diperbarui tiap 15 detik.
        </p>
      </div>
      <NButton v-if="MOCK_AKTIF" size="small" dashed @click="simulasi">Simulasikan nilai kritis baru</NButton>
    </header>

    <p v-if="galat" class="teks-kritis" role="alert">Daftar gagal dimuat: {{ galat }}</p>
    <p v-else-if="!memuat && !daftar.length" class="kosong">Belum ada nilai kritis hari ini.</p>

    <div v-if="daftar.length" class="gulir">
      <table class="tabel">
        <thead>
          <tr>
            <th class="k-status">Status</th><th class="k-pasien">Pasien</th><th class="k-hasil">Hasil</th><th>Hasil keluar</th>
            <th>Respons analis</th><th>Lapor</th><th>Validasi dokter</th><th>Durasi total</th><th class="k-aksi"><span class="sr">Aksi</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in daftar" :key="c.id" :class="`s-${c.status}`">
            <td>
              <span class="status" :class="c.status">
                <component :is="IKON[c.status]" :size="16" aria-hidden="true" />{{ NAMA_STATUS[c.status] }}
              </span>
              <small v-if="c.status === 'escalated' && c.escalation_due_at" class="sub">Batas lewat {{ jam(c.escalation_due_at) }}</small>
              <small v-else-if="c.status === 'awaiting_doctor' && c.escalation_due_at" class="sub">Eskalasi pukul {{ jam(c.escalation_due_at) }}</small>
            </td>
            <td>
              <strong>{{ c.patient.name }}</strong>
              <small class="sub"><span class="kode">{{ c.patient.mrn }}</span>, {{ c.patient.ward }}</small>
            </td>
            <td>
              {{ c.parameter }}
              <span class="hasil-baris"><strong class="kode nilai">{{ c.value }}</strong> <span class="kode">{{ c.unit }}</span></span>
              <small class="sub kode hasil-baris">Batas {{ batasKritis(c) }}</small>
            </td>
            <td class="waktu"><span class="kode">{{ jam(c.resulted_at) }}</span></td>
            <td v-for="(w, i) in [c.handled_at, c.reported_at, c.doctor_validated_at]" :key="i" class="waktu">
              <template v-if="w"><span class="kode">{{ jam(w) }}</span><small class="sub">{{ selisih(c.resulted_at, w) }}</small></template>
              <span v-else class="redup">-</span>
              <!-- Status WhatsApp ke dokter, hanya baca. Tindakan kirim ulang ada di Hasil > Perlu validasi. -->
              <span v-if="i === 2 && c.wa_status" class="wa-kecil"><WaStatusBadge :status="c.wa_status" /></span>
            </td>
            <td class="waktu">
              <span class="kode">{{ total(c).teks }}</span>
              <small v-if="total(c).berjalan" class="sub">masih berjalan</small>
            </td>
            <td>
              <NButton v-if="analis && c.status === 'handled' && !ingatan.sedangSaya.has(c.id)" size="small" @click="ingatan.mulaiLapor(c.id)">
                Lanjutkan laporan
              </NButton>
              <NButton v-else-if="laporDariDaftar && (c.status === 'new' || c.status === 'handled')" size="small"
                :type="c.status === 'new' ? 'error' : 'default'" :loading="sibukTangani === c.id" :disabled="sibukTangani !== null"
                @click="bukaLapor(c)">
                {{ c.status === 'new' ? 'Tangani dan lapor' : 'Isi laporan' }}
              </NButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <LaporDialog v-if="laporDariDaftar" :kasus="kasusDibuka" :sibuk="sibukSimpan" :galat="galatLapor"
      @tutup="dibuka = null" @simpan="simpanLapor" />
  </section>
</template>

<style scoped>
.daftar { padding: 0.9rem 1.1rem; }
.kepala { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 0.7rem; }
.kepala p { margin: 0.2rem 0 0; }
.kosong { color: var(--ink-2); margin: 0; }
.teks-kritis { color: var(--critical); font-weight: 700; }
/* position: relative menahan label .sr (position: absolute) di dalam wadah gulir; tanpa itu label ikut melebarkan
   seluruh dokumen (audit tata letak T-03). */
.gulir { overflow-x: auto; position: relative; }
.tabel { width: 100%; border-collapse: collapse; min-width: 1000px; }
.tabel th { text-align: left; font-weight: 700; color: var(--ink-2); border-bottom: 1px solid var(--rule); padding: 0.4rem 0.5rem; font-size: 0.86rem; }
.tabel td { padding: 0.5rem; border-bottom: 1px solid var(--rule-2); vertical-align: top; font-size: 0.92rem; }
.tabel td.kode { white-space: nowrap; font-size: 0.86rem; }
/* T-10: jam dan selisihnya ("+5 menit", "masih berjalan") dibaca sebagai satu kesatuan; tidak dilipat per kata. */
.tabel td.waktu .kode, .tabel td.waktu .sub { white-space: nowrap; }
.sub { display: block; color: var(--ink-3); font-size: 0.8rem; margin-top: 0.1rem; }
.nilai { color: #a42526; }
.k-status { width: 13rem; }
.k-pasien { width: 14rem; }
.k-hasil { width: 13.5rem; }
.hasil-baris { white-space: nowrap; }
.status { display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 700; }
.status.new, .status.escalated { color: var(--critical); }
.status.awaiting_doctor { color: var(--warning-ink); }
.status.handled { color: var(--steel); }
.status.done { color: var(--good); }
.wa-kecil { display: block; margin-top: 0.2rem; font-size: 0.8rem; }
/* Eskalasi: baris disorot dan diberi garis merah, selain ikon dan teks "Eskalasi". */
tr.s-escalated td { background: var(--critical-bg); }
tr.s-escalated td:first-child { box-shadow: inset 4px 0 0 var(--critical); }
tr.s-new td:first-child { box-shadow: inset 4px 0 0 var(--critical); }
tr.s-done td { color: var(--ink-2); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
