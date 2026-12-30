<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useMessage } from 'naive-ui'
import { BellRing, ClipboardPen, TriangleAlert, VolumeX, WifiOff } from 'lucide-vue-next'
import { criticalApi } from '@/api/critical'
import type { CriticalCase, CriticalReportBody } from '@/api/types'
import { useAlarmSound } from '@/hooks/useAlarmSound'
import { KUNCI_KASUS_KRITIS, usePollingCases } from '@/hooks/usePollingCases'
import { useAlarmKritis } from '@/stores/alarmKritis'
import { useSesi } from '@/stores/sesi'
import JalurNotifikasi from '@/layouts/JalurNotifikasi.vue'
import { KUNCI_NOTIFIKASI_ALARM, type ButirNotifikasi } from '@/layouts/jalurNotifikasi'
import CriticalModal from './CriticalModal.vue'
import SoundActivationBanner from './SoundActivationBanner.vue'
import { FITUR_KRITIS_WA, PERAN_ALARM, PERAN_PANTAU } from './flag'
import { antreanAlarm, kunciAlarm, type ButirAlarm } from './logika'

/**
 * Dipasang sekali di layout utama, aktif di semua halaman LIS.
 * - Analis/koordinator: banner aktivasi suara, modal merah yang memblokir, dan suara alarm.
 * - Admin/dokter PK: hanya pemberitahuan ringkas tanpa suara dan tanpa modal.
 * Pemberitahuan ringkas (pemantauan terputus, laporan tertunda, suara belum aktif, eskalasi, kasus baru) tidak lagi
 * ditampilkan di sini, tetapi dikirim ke jalur notifikasi AppLayout lewat inject (audit tata letak T-01), supaya
 * semua notifikasi global ada dalam satu baris. Tanpa AppLayout, komponen ini menampilkan jalurnya sendiri.
 * Selama feature flag mati, komponen ini tidak menampilkan apa pun dan tidak memanggil API.
 */
const sesi = useSesi()
const ingatan = useAlarmKritis()
const suara = useAlarmSound()
const pesan = useMessage()
const queryClient = useQueryClient()

const bolehAlarm = computed(() => FITUR_KRITIS_WA && sesi.punyaPeran(...PERAN_ALARM))
const bolehPantau = computed(() => FITUR_KRITIS_WA && !bolehAlarm.value && sesi.punyaPeran(...PERAN_PANTAU))
const { data, galat: galatPolling } = usePollingCases(() => bolehAlarm.value || bolehPantau.value)

const antrean = computed(() => (bolehAlarm.value ? antreanAlarm(data.value, ingatan.dikenali, ingatan.sedangSaya) : []))
const adaBunyi = computed(() => antrean.value.some((b) => b.berbunyi))
const tampilModal = computed(() => antrean.value.length > 0 && (adaBunyi.value || !ingatan.diperkecil))
const laporanTertunda = computed(() => antrean.value.filter((b) => b.jenis === 'lapor').length)

watch(adaBunyi, (v) => (v ? suara.mulai() : suara.berhenti()), { immediate: true })
// Ganti pengguna (keluar/masuk) = ingatan layar dikosongkan.
watch(() => sesi.pengguna?.id, () => ingatan.reset())
onBeforeUnmount(() => suara.berhenti())

const kini = ref(Date.now())
let detak: ReturnType<typeof setInterval>
onMounted(() => { detak = setInterval(() => { kini.value = Date.now() }, 1000) })
onBeforeUnmount(() => clearInterval(detak))

const sibuk = ref(false)
const galat = ref('')

function perbarui(id: number, ubah: Partial<CriticalCase>) {
  queryClient.setQueryData<CriticalCase[]>(KUNCI_KASUS_KRITIS, (lama) => lama?.map((c) => (c.id === id ? { ...c, ...ubah } : c)))
}

async function tangani(b: ButirAlarm) {
  // Klik "Tangani" adalah interaksi pengguna: kesempatan membuka izin suara untuk alarm berikutnya.
  if (!suara.aktif.value) void suara.aktifkan()
  sibuk.value = true
  galat.value = ''
  try {
    const { handled_at } = await criticalApi.acknowledge(b.kasus.id)
    if (b.jenis === 'eskalasi') {
      ingatan.kenali(kunciAlarm(b.kasus))
    } else {
      ingatan.mulaiLapor(b.kasus.id)
      // Langsung tampilkan formulir tanpa menunggu polling berikutnya; suara berhenti bila tidak ada kasus baru lain.
      perbarui(b.kasus.id, { status: 'handled', handled_at })
    }
  } catch (e) {
    galat.value = `Gagal mencatat "Tangani": ${(e as Error).message} Alarm tetap berbunyi; coba lagi.`
  } finally {
    sibuk.value = false
  }
}

async function simpan(id: number, body: CriticalReportBody) {
  sibuk.value = true
  galat.value = ''
  try {
    const baru = await criticalApi.report(id, body)
    ingatan.selesaiLapor(id)
    perbarui(id, baru)
    pesan.success('Laporan nilai kritis disimpan. Kasus menunggu validasi dokter PK.')
  } catch (e) {
    galat.value = `Laporan belum tersimpan: ${(e as Error).message}`
  } finally {
    sibuk.value = false
  }
}

// ---------------------------------------------------------------- jalur notifikasi (T-01)
const suaraDitunda = ref(false)
const KE_NILAI_KRITIS = { name: 'nilai-kritis' }

/** Butir untuk jalur notifikasi. Kalimat lengkap = teks banner lama apa adanya. */
const butir = computed<ButirNotifikasi[]>(() => {
  const hasil: ButirNotifikasi[] = []
  if (!bolehAlarm.value && !bolehPantau.value) return hasil
  if (galatPolling.value) {
    hasil.push({ kunci: 'kritis-terputus', nada: 'kritis', ikon: WifiOff, ringkas: 'Pemantauan kritis terputus',
      kalimat: `Pemantauan nilai kritis terputus (${galatPolling.value}). Nilai kritis baru tidak akan muncul sampai sambungan pulih.` })
  }
  if (bolehAlarm.value) {
    if (suaraDitunda.value && !suara.aktif.value) {
      hasil.push(suara.didukung
        ? { kunci: 'suara-mati', nada: 'waspada', ikon: VolumeX, ringkas: 'Suara alarm belum aktif',
          kalimat: 'Suara alarm nilai kritis belum aktif. Aktifkan', aksi: () => { void suara.aktifkan() } }
        : { kunci: 'suara-mati', nada: 'waspada', ikon: VolumeX, ringkas: 'Suara alarm tidak didukung',
          kalimat: 'Suara alarm nilai kritis belum aktif: browser ini tidak bisa memutar suara alarm.' })
    }
    if (!tampilModal.value && laporanTertunda.value) {
      hasil.push({ kunci: 'kritis-tertunda', nada: 'kritis', ikon: ClipboardPen, ringkas: `Laporan kritis belum disimpan (${laporanTertunda.value})`,
        kalimat: `${laporanTertunda.value} laporan nilai kritis belum disimpan. Lanjutkan`, aksi: () => { ingatan.diperkecil = false } })
    }
    return hasil
  }
  const eskalasi = data.value.filter((c) => c.status === 'escalated').length
  const baru = data.value.filter((c) => c.status === 'new').length
  if (eskalasi) {
    hasil.push({ kunci: 'kritis-eskalasi', nada: 'kritis', ikon: TriangleAlert, ke: KE_NILAI_KRITIS, ringkas: `Eskalasi nilai kritis (${eskalasi})`,
      kalimat: `${eskalasi} eskalasi nilai kritis: belum ada validasi dokter PK` })
  }
  if (baru) {
    hasil.push({ kunci: 'kritis-baru', nada: 'kritis', ikon: BellRing, ke: KE_NILAI_KRITIS, ringkas: `Nilai kritis baru (${baru})`,
      kalimat: `${baru} nilai kritis baru belum ditangani analis` })
  }
  return hasil
})

const jalur = inject(KUNCI_NOTIFIKASI_ALARM, null)
if (jalur) {
  watch(butir, (b) => { jalur.value = b }, { immediate: true })
  onBeforeUnmount(() => { jalur.value = [] })
}
</script>

<template>
  <div v-if="bolehAlarm || bolehPantau" class="alarm-kritis">
    <template v-if="bolehAlarm">
      <SoundActivationBanner v-model:ditunda="suaraDitunda" />
      <CriticalModal v-if="antrean.length" :tampil="tampilModal" :antrean="antrean" :kini="kini" :berbunyi="adaBunyi" :sibuk="sibuk" :galat="galat"
        :suara-aktif="suara.aktif.value" @aktifkan-suara="suara.aktifkan()" @tangani="tangani" @simpan="simpan" @perkecil="ingatan.diperkecil = true" />
    </template>
    <JalurNotifikasi v-if="!jalur" :butir="butir" />
  </div>
</template>

<style scoped>
/* Isinya tinggal banner aktivasi suara (dan modal, yang dipindah ke body). Kosong = tidak memakan tempat. */
.alarm-kritis { display: flex; flex-direction: column; align-items: stretch; margin: -0.5rem 0 1rem; }
.alarm-kritis:empty { display: none; }
.alarm-kritis > :deep(.banner) { margin-bottom: 0; }
</style>
