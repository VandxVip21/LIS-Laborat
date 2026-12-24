<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useMessage } from 'naive-ui'
import { instrumentApi, keInput, type Instrument, type InstrumentInput, type TestStage } from '@/api/instruments'
import { useSesi } from '@/stores/sesi'
import DaftarAlat from './DaftarAlat.vue'
import DialogKoneksi from './DialogKoneksi.vue'
import FormAlat from './FormAlat.vue'
import { PERAN_UBAH_ALAT, PERAN_UJI_KONEKSI } from './flag'
import { isianDari, type IsianAlat } from './formAlat'
import type { TargetUji } from './popupKoneksi'
import { SUMBER_STATUS_ALAT, useStatusAlat } from './useStatusAlat'

/**
 * Bagian "Koneksi alat" di halaman Alat lab (flag VITE_FITUR_KONEKSI_ALAT): daftar alat dengan status, form
 * tambah/ubah, dan pop-up "Menghubungkan". Data alat dari sumber bersama AlatView (satu query /alat/status).
 */
const props = withDefaults(defineProps<{ intervalTesMs?: number }>(), { intervalTesMs: 1000 })

const sesi = useSesi()
const pesan = useMessage()
const sumber = inject(SUMBER_STATUS_ALAT, null) ?? useStatusAlat()
const bolehUbah = computed(() => sesi.punyaPeran(...PERAN_UBAH_ALAT))
const bolehUji = computed(() => sesi.punyaPeran(...PERAN_UJI_KONEKSI))

/** Elemen yang membuka form/pop-up: fokus kembali ke sini saat ditutup. */
let pemicu: HTMLElement | null = null
const catatPemicu = () => { pemicu = document.activeElement instanceof HTMLElement ? document.activeElement : null }

// ---------------------------------------------------------------- form
const formBuka = ref(false)
const alatId = ref<number | null>(null)
const isianAwal = shallowRef<IsianAlat | null>(null)
const sibukSimpan = ref(false)
const galatSimpan = ref('')

function bukaForm(a: Instrument | null, isian: IsianAlat | null = null, catat = true) {
  if (catat) catatPemicu()
  alatId.value = a?.id ?? null
  isianAwal.value = isian ?? (a ? isianDari(keInput(a) ?? a) : null)
  galatSimpan.value = ''
  formBuka.value = true
}

function tutupForm() {
  formBuka.value = false
  void kembalikanFokus(alatId.value)
}

async function simpan(input: InstrumentInput) {
  sibukSimpan.value = true
  galatSimpan.value = ''
  try {
    const id = alatId.value === null ? await instrumentApi.create(input) : await instrumentApi.update(alatId.value, input)
    alatId.value = id
    formBuka.value = false
    void sumber.segarkan()
    // Setelah Simpan, pop-up koneksi langsung terbuka. Fokus nanti kembali ke pemicu form ("Tambah alat"/"Ubah").
    bukaUji({ id, input }, false)
  } catch (e) {
    galatSimpan.value = (e as Error).message
  } finally {
    sibukSimpan.value = false
  }
}

// ---------------------------------------------------------------- pop-up koneksi
const uji = shallowRef<(TargetUji & { kunci: number }) | null>(null)
let nomorUji = 0
let keForm = false

function bukaUji(t: TargetUji, catat = true) {
  if (catat) catatPemicu()
  nomorUji += 1
  uji.value = { ...t, kunci: nomorUji }
}

function mintaUji(a: Instrument) {
  const input = keInput(a)
  if (input) bukaUji({ id: a.id, input })
}

function tesAkhir() { void sumber.segarkan() }

function ujiDitutup(stage: TestStage | null) {
  const t = uji.value
  if (!t) return
  void sumber.segarkan()
  if (stage === 'done') {
    sorot(t.id)
    const teks = `${t.input.name} terhubung.`
    pesan.success(teks)
    // Toast Naive UI tidak diumumkan pembaca layar; teks yang sama diumumkan lewat wilayah aria-live di bawah.
    void umumkan(teks)
  }
}

/** Wilayah aria-live="polite" selalu ada di DOM; dikosongkan dulu supaya teks yang sama tetap diumumkan ulang. */
const kabar = ref('')
async function umumkan(teks: string) {
  kabar.value = ''
  await nextTick()
  kabar.value = teks
}

function ubahPengaturan(t: TargetUji) {
  keForm = true
  bukaForm(null, isianDari(t.input), false)
  alatId.value = t.id
}

async function ujiTertutup() {
  const id = uji.value?.id ?? null
  uji.value = null
  if (keForm) { keForm = false; return } // form mengambil fokus sendiri
  await kembalikanFokus(id)
}

/** Fokus kembali ke tombol pemicu; bila sudah tidak ada (mis. baris berubah), ke tombol aksi baris alat itu. */
async function kembalikanFokus(id: number | null) {
  await nextTick()
  if (formBuka.value || uji.value) return
  if (pemicu?.isConnected) { pemicu.focus(); return }
  const cadangan = id !== null ? document.querySelector<HTMLElement>(`tr[data-alat="${id}"] button`) : null
  cadangan?.focus()
}

// ---------------------------------------------------------------- sorot baris yang baru tersambung
const sorotId = ref<number | null>(null)
let jedaSorot: ReturnType<typeof setTimeout> | undefined
function sorot(id: number) {
  clearTimeout(jedaSorot)
  sorotId.value = id
  jedaSorot = setTimeout(() => { sorotId.value = null; kabar.value = '' }, 5_000)
}

const kini = ref(Date.now())
let detak: ReturnType<typeof setInterval> | undefined
onMounted(() => { detak = setInterval(() => { kini.value = Date.now() }, 30_000) })
onBeforeUnmount(() => { clearInterval(detak); clearTimeout(jedaSorot) })
</script>

<template>
  <DaftarAlat :daftar="sumber.daftar.value" :memuat="sumber.memuat.value" :galat="sumber.galat.value" :boleh-ubah="bolehUbah"
    :boleh-uji="bolehUji" :sorot-id="sorotId" :kini="kini" @tambah="bukaForm(null)" @ubah="(a) => bukaForm(a)" @uji="mintaUji" />
  <FormAlat v-if="bolehUbah" :show="formBuka" :alat-id="alatId" :awal="isianAwal" :kategori="sumber.kategori.value"
    :profil="sumber.profil.value" :sibuk="sibukSimpan" :galat-server="galatSimpan" @tutup="tutupForm" @simpan="simpan" />
  <DialogKoneksi v-if="uji" :key="uji.kunci" :target="uji" :boleh-ubah="bolehUbah" :interval-ms="props.intervalTesMs"
    @akhir="tesAkhir" @tutup="ujiDitutup" @ubah="ubahPengaturan" @tertutup="ujiTertutup" />
  <p class="sr" aria-live="polite" data-kabar-koneksi>{{ kabar }}</p>
</template>

<style scoped>
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
