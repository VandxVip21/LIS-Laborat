<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useMessage } from 'naive-ui'
import { BellRing, ClipboardPen, TriangleAlert, WifiOff } from 'lucide-vue-next'
import { criticalApi } from '@/api/critical'
import type { CriticalCase, CriticalReportBody } from '@/api/types'
import { useAlarmSound } from '@/hooks/useAlarmSound'
import { KUNCI_KASUS_KRITIS, usePollingCases } from '@/hooks/usePollingCases'
import { useAlarmKritis } from '@/stores/alarmKritis'
import { useSesi } from '@/stores/sesi'
import CriticalModal from './CriticalModal.vue'
import SoundActivationBanner from './SoundActivationBanner.vue'
import { FITUR_KRITIS_WA, PERAN_ALARM, PERAN_PANTAU } from './flag'
import { antreanAlarm, kunciAlarm, type ButirAlarm } from './logika'

/**
 * Dipasang sekali di layout utama, aktif di semua halaman LIS.
 * - Analis/koordinator: banner aktivasi suara, modal merah yang memblokir, dan suara alarm.
 * - Admin/dokter PK: hanya banner ringkas tanpa suara dan tanpa modal.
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

const ringkasPantau = computed(() => ({
  baru: data.value.filter((c) => c.status === 'new').length,
  eskalasi: data.value.filter((c) => c.status === 'escalated').length,
}))
</script>

<template>
  <div v-if="bolehAlarm || bolehPantau" class="alarm-kritis">
    <p v-if="galatPolling" class="terputus" role="alert">
      <WifiOff :size="16" aria-hidden="true" />
      Pemantauan nilai kritis terputus ({{ galatPolling }}). Nilai kritis baru tidak akan muncul sampai sambungan pulih.
    </p>

    <template v-if="bolehAlarm">
      <SoundActivationBanner />
      <button v-if="!tampilModal && laporanTertunda" type="button" class="tertunda" @click="ingatan.diperkecil = false">
        <ClipboardPen :size="16" aria-hidden="true" />
        {{ laporanTertunda }} laporan nilai kritis belum disimpan. <strong>Lanjutkan</strong>
      </button>
      <CriticalModal v-if="antrean.length" :tampil="tampilModal" :antrean="antrean" :kini="kini" :berbunyi="adaBunyi" :sibuk="sibuk" :galat="galat"
        :suara-aktif="suara.aktif.value" @aktifkan-suara="suara.aktifkan()" @tangani="tangani" @simpan="simpan" @perkecil="ingatan.diperkecil = true" />
    </template>

    <div v-else-if="ringkasPantau.baru || ringkasPantau.eskalasi" class="pantau" role="status">
      <RouterLink v-if="ringkasPantau.eskalasi" :to="{ name: 'nilai-kritis' }" class="butir kritis">
        <TriangleAlert :size="16" aria-hidden="true" />
        {{ ringkasPantau.eskalasi }} eskalasi nilai kritis: belum ada validasi dokter PK
      </RouterLink>
      <RouterLink v-if="ringkasPantau.baru" :to="{ name: 'nilai-kritis' }" class="butir kritis">
        <BellRing :size="16" aria-hidden="true" />
        {{ ringkasPantau.baru }} nilai kritis baru belum ditangani analis
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.alarm-kritis { display: flex; flex-direction: column; align-items: flex-start; gap: 0.5rem; margin: -0.5rem 0 0.5rem; }
.alarm-kritis:empty { display: none; }
.alarm-kritis > :deep(.banner) { align-self: stretch; margin-bottom: 0.5rem; }
.terputus, .tertunda, .butir {
  display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.45rem 0.8rem; border-radius: 4px; margin: 0;
  font: inherit; font-weight: 700; text-decoration: none; border: 0; border-left: 4px solid;
}
.terputus { background: var(--critical-bg); color: var(--critical); border-color: var(--critical); }
.tertunda { background: var(--critical-bg); color: #a42526; border-color: var(--critical); cursor: pointer; min-height: 36px; }
.tertunda strong { text-decoration: underline; }
.pantau { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.butir.kritis { background: var(--critical-bg); color: var(--critical); border-color: var(--critical); }
</style>
