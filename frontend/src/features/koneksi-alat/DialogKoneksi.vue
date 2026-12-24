<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NButton, NModal } from 'naive-ui'
import { Check, Circle, CircleCheck, CircleSlash, CircleX, Clock, Hourglass, LoaderCircle, X } from 'lucide-vue-next'
import type { TestStage } from '@/api/instruments'
import { jam } from '@/lib/format'
import AnalyzerIcon from './AnalyzerIcon.vue'
import ServerPcIcon from './ServerPcIcon.vue'
import {
  panduanGalat, pengumuman, statusLangkah, tampilanDari, teksLangkah, TEKS_STATUS, type StatusLangkah, type TargetUji,
} from './popupKoneksi'
import { useTesKoneksi } from './useTesKoneksi'

/**
 * Pop-up "Menghubungkan <alat>": menjalankan satu tes koneksi dan menampilkan tiga langkahnya, lalu hasilnya
 * (berhasil, siap menerima, gagal per kode galat, dibatalkan).
 *
 * Menutup selama tes berjalan (X, Escape) = Batalkan tes (DELETE), tahap "Dibatalkan" tampil sebentar, lalu tertutup.
 * Klik di luar pop-up tidak menutup selama tes berjalan. Setelah tahap akhir, pop-up bebas ditutup. Bila DELETE gagal,
 * pesan tampil dan pop-up tetap terbuka. Dipasang dengan `v-if` + `key` oleh pemanggil: satu instans per tes.
 */
const props = withDefaults(defineProps<{
  target: TargetUji
  bolehUbah: boolean
  /** Interval polling tes (ms). */
  intervalMs?: number
  /** Lama tahap "Dibatalkan" tampil sebelum pop-up tertutup sendiri, setelah X/Escape. */
  jedaTutupMs?: number
}>(), { intervalMs: 1000, jedaTutupMs: 1200 })
const emit = defineEmits<{
  /** Tes mencapai tahap akhir: pemanggil memuat ulang status alat. */
  akhir: [stage: TestStage]
  /** Pop-up mulai tertutup; `stage` = tahap terakhir (null bila tes tidak pernah dimulai). */
  tutup: [stage: TestStage | null]
  /** "Ubah pengaturan": kembali ke form dengan isian terakhir. */
  ubah: [TargetUji]
  /** Animasi tutup selesai: pemanggil boleh melepas komponen dan mengembalikan fokus. */
  tertutup: []
}>()

const k = useTesKoneksi({ intervalMs: props.intervalMs })
// Dimulai di setup, bukan onMounted: render pertama sudah "memulai" (judul Menghubungkan, hanya Batalkan). onMounted
// anak (jebakan fokus NModal) berjalan lebih dulu; bila tes baru dimulai di onMounted pop-up sekilas menampilkan tombol
// Tutup/Hubungkan lagi, dan fokus yang sempat ditaruh di sana jatuh ke <body> saat tombol itu hilang.
void k.mulai(props.target.id)
const buka = ref(true)
const lihatLog = ref(false)
const judulDialog = ref<HTMLElement | null>(null)
const judulHasil = ref<HTMLElement | null>(null)
let jedaTutup: ReturnType<typeof setTimeout> | undefined

const input = computed(() => props.target.input)
const nama = computed(() => input.value.name)
const c = computed(() => input.value.connection)
const langkah = computed(() => teksLangkah(input.value))
const status = computed(() => statusLangkah(k.tes.value))
const tampilan = computed(() => {
  if (k.galat.value && (!k.tes.value || !k.selesai.value)) return 'galat' as const
  return tampilanDari(k.tes.value, k.memulai.value)
})
const berjalan = computed(() => k.berjalan.value)
/** 409: tes lain untuk alat ini masih berjalan. Pemberitahuan netral, bukan kegagalan. */
const tesLain = computed(() => tampilan.value === 'galat' && k.galat.value?.kode === 'tes_lain')
const panduan = computed(() => panduanGalat(k.tes.value?.error_code ?? null, input.value))
const judulGagal = computed(() => {
  const kode = k.tes.value?.error_code
  if (!kode || kode === 'unknown' || kode === 'service_not_running') return panduan.value.judul
  return `Gagal terhubung: ${panduan.value.judul.charAt(0).toLowerCase()}${panduan.value.judul.slice(1)}`
})
const judul = computed(() => (berjalan.value || tampilan.value === 'memulai' ? `Menghubungkan ${nama.value}` : `Koneksi ${nama.value}`))
const peran = computed(() => (tampilan.value === 'gagal' || (tampilan.value === 'galat' && !tesLain.value) ? 'alertdialog' : 'dialog'))
const kelasIlustrasi = computed(() => (tesLain.value ? 'h-info' : `h-${tampilan.value}`))
const kabar = computed(() => (berjalan.value ? pengumuman(k.tes.value, langkah.value) : ''))

const alamatAlat = computed(() => {
  const x = c.value
  if (x.type === 'tcp_client') return `${x.host}:${x.port}`
  if (x.type === 'tcp_server') return x.allowed_ips ? `IP ${x.allowed_ips}` : 'IP belum dibatasi'
  return `${x.baud} ${x.framing}`
})
const alamatServer = computed(() => {
  const x = c.value
  if (x.type === 'tcp_server') return `port ${x.port}`
  if (x.type === 'serial') return x.serial_port ?? ''
  return 'LIS sebagai client'
})
const alamatLengkap = computed(() => {
  const x = c.value
  if (x.type === 'tcp_client') return `${x.host}:${x.port}`
  if (x.type === 'tcp_server') return `Port ${x.port} di server LIS${x.allowed_ips ? `, dari ${x.allowed_ips}` : ''}`
  return `${x.serial_port}, ${x.baud} ${x.framing}`
})
const label = computed(() => (c.value.type === 'serial' ? 'Serial' : 'TCP/IP'))
const protokol = computed(() => `${input.value.protocol === 'hl7' ? 'HL7 v2.x' : 'ASTM E1381/E1394'}, ${input.value.direction === 'bi' ? 'dua arah' : 'satu arah'}`)

const IKON: Record<StatusLangkah, unknown> = {
  menunggu: Circle, berjalan: LoaderCircle, selesai: CircleCheck, gagal: CircleX, dibatalkan: CircleSlash,
}

/**
 * Fokus awal di judul pop-up (bukan tombol pertama): tombol yang ada selama proses hanya Batalkan, dan jebakan fokus
 * Naive UI (vueuc) melewatkan <button> biasa tanpa atribut tabindex. Judul juga tetap ada di semua tampilan.
 */
const fokusJudul = async () => { await nextTick(); judulDialog.value?.focus() }
onMounted(fokusJudul)
onBeforeUnmount(() => clearTimeout(jedaTutup))

watch(() => k.selesai.value, (s) => { if (s && k.tes.value) emit('akhir', k.tes.value.stage) })
const proses = (t: string | undefined) => t === 'berjalan' || t === 'memulai'
watch(tampilan, async (t, lama) => {
  // Coba lagi / Hubungkan lagi: tombol yang ditekan hilang, fokus dipindah ke judul supaya tidak jatuh ke <body>.
  if (proses(t)) { if (!proses(lama)) await fokusJudul(); return }
  // Hasil akhir (atau galat) diberi fokus, supaya pembaca layar langsung membacanya.
  lihatLog.value = false
  await nextTick()
  judulHasil.value?.focus()
})

function tutup() {
  clearTimeout(jedaTutup)
  if (!buka.value) return
  buka.value = false
  emit('tutup', k.tes.value?.stage ?? null)
}

/** X, Escape, atau klik di luar. Selama tes berjalan: batalkan dulu (klik di luar diabaikan). */
async function mintaTutup(asal: 'tombol' | 'luar') {
  if (!berjalan.value) return tutup()
  if (asal === 'luar') return
  if (k.memulai.value) { k.hentikan(); return tutup() }
  const ok = await k.batalkan()
  if (!ok) return // pesan galat Batalkan tampil; pop-up tetap terbuka
  jedaTutup = setTimeout(tutup, props.jedaTutupMs)
}

async function batalkan() { await k.batalkan() }
function cobaLagi() { lihatLog.value = false; void k.mulai(props.target.id) }
function ubahPengaturan() { tutup(); emit('ubah', props.target) }
</script>

<template>
  <NModal :show="buka" :mask-closable="!berjalan" :close-on-esc="true" :auto-focus="false" :trap-focus="true"
    @update:show="(v: boolean) => { if (!v) mintaTutup('tombol') }" @mask-click="mintaTutup('luar')" @after-leave="emit('tertutup')">
    <div class="dialog-koneksi" :role="peran" aria-modal="true" aria-labelledby="judul-dialog-koneksi"
      :aria-describedby="berjalan ? 'sub-dialog-koneksi' : undefined" :aria-busy="berjalan ? 'true' : undefined"
      :data-tampilan="tampilan">
      <header class="kepala">
        <div>
          <h2 id="judul-dialog-koneksi" ref="judulDialog" tabindex="-1">{{ judul }}</h2>
          <p v-if="berjalan" id="sub-dialog-koneksi" class="redup">Biarkan jendela ini terbuka selama proses berjalan.</p>
        </div>
        <!-- tabindex="0" eksplisit: tanpa atribut ini jebakan fokus vueuc tidak menganggap tombol ini bisa difokus,
             sehingga Tab yang memutar dari tombol terakhir melompatinya. Label berbeda dari tombol "Tutup" di footer. -->
        <button type="button" class="tutup" tabindex="0" :aria-label="berjalan ? 'Batalkan tes dan tutup' : 'Tutup jendela'"
          @click="mintaTutup('tombol')">
          <X :size="20" aria-hidden="true" />
        </button>
      </header>

      <!-- Ilustrasi: analyzer ↔ server LIS -->
      <div class="ilustrasi" :class="kelasIlustrasi">
        <div class="ujung">
          <AnalyzerIcon :size="84" />
          <strong>{{ nama }}</strong>
          <span class="kode">{{ alamatAlat }}</span>
        </div>
        <div class="jalur" :class="{ bergerak: berjalan }" aria-hidden="true">
          <span class="garis" />
          <template v-if="berjalan">
            <span class="titik ke-kanan" />
            <span class="titik ke-kanan tunda" />
            <span class="titik ke-kiri" />
          </template>
          <span v-else class="tanda">
            <Check v-if="tampilan === 'berhasil'" :size="16" />
            <Clock v-else-if="tampilan === 'siap'" :size="16" />
            <CircleSlash v-else-if="tampilan === 'dibatalkan'" :size="16" />
            <Hourglass v-else-if="tesLain" :size="14" />
            <X v-else :size="16" />
          </span>
          <span class="label-jalur">{{ label }}</span>
        </div>
        <div class="ujung" :class="{ denyut: berjalan }">
          <ServerPcIcon :size="84" :aktif="berjalan" />
          <strong>Server LIS</strong>
          <span class="kode">{{ alamatServer }}</span>
        </div>
      </div>

      <!-- Tiga langkah -->
      <ol v-if="tampilan !== 'galat'" class="langkah" aria-label="Langkah koneksi">
        <li v-for="(teks, i) in langkah" :key="i" :class="`s-${status[i]}`">
          <component :is="IKON[status[i]]" :size="20" class="ikon" aria-hidden="true" />
          <span class="teks-langkah">
            <span>{{ teks }}</span>
            <small v-if="i === 1 && k.tes.value?.latency_ms !== null && k.tes.value?.latency_ms !== undefined && status[1] === 'selesai'"
              class="kode redup latensi">{{ k.tes.value.latency_ms }} ms</small>
          </span>
          <span class="status-langkah">{{ TEKS_STATUS[status[i]] }}</span>
        </li>
      </ol>
      <p class="sr" aria-live="polite">{{ kabar }}</p>

      <!-- Log: terbuka selama berjalan, di balik "Lihat log" setelah selesai -->
      <div v-if="(berjalan || lihatLog) && k.tes.value" id="log-tes-koneksi" class="log" role="log" aria-label="Log tes koneksi">
        <p v-if="!k.tes.value.log.length" class="redup">Menunggu layanan interfacing…</p>
        <p v-for="(baris, i) in k.tes.value.log" :key="i"><span class="waktu">{{ jam(baris.at) }}:{{ baris.at.slice(17, 19) }}</span> {{ baris.text }}</p>
      </div>

      <!-- Hasil -->
      <section v-if="tampilan === 'berhasil'" class="hasil h-berhasil">
        <CircleCheck :size="44" class="ikon-hasil" aria-hidden="true" />
        <div>
          <h3 ref="judulHasil" tabindex="-1">Berhasil terkoneksi</h3>
          <p>{{ nama }} sudah tersambung ke LIS dan pengaturannya tersimpan.</p>
          <dl class="rincian">
            <dt>Alamat</dt><dd class="kode">{{ alamatLengkap }}</dd>
            <dt>Protokol</dt><dd>{{ protokol }}</dd>
            <dt>Waktu respons</dt><dd class="kode">{{ k.tes.value?.latency_ms ?? '-' }} ms</dd>
            <dt>Tersambung pukul</dt><dd class="kode">{{ jam(k.tes.value?.connected_at) }}</dd>
          </dl>
        </div>
      </section>

      <section v-else-if="tampilan === 'siap'" class="hasil h-siap">
        <Clock :size="44" class="ikon-hasil" aria-hidden="true" />
        <div>
          <h3 ref="judulHasil" tabindex="-1">Siap menerima data</h3>
          <p>
            Port <span class="kode">{{ c.port }}</span> di server LIS sudah terbuka dan pengaturan tersimpan, tetapi {{ nama }}
            belum menyambung dalam {{ k.tes.value?.timeout_seconds }} detik. Ini normal: banyak alat baru menyambung saat ada hasil.
          </p>
          <p class="judul-daftar">Langkah berikutnya</p>
          <ol class="periksa">
            <li>Jalankan satu sampel atau QC di alat, atau kirim ulang hasil terakhir dari menu alat.</li>
            <li>Status di daftar alat akan berubah menjadi Terhubung begitu alat menyambung.</li>
          </ol>
        </div>
      </section>

      <section v-else-if="tampilan === 'gagal'" class="hasil h-gagal">
        <CircleX :size="44" class="ikon-hasil" aria-hidden="true" />
        <div>
          <h3 ref="judulHasil" tabindex="-1">{{ judulGagal }}</h3>
          <p class="penjelasan">{{ panduan.ringkas }}</p>
          <p class="judul-daftar">Periksa hal berikut</p>
          <ul class="periksa">
            <li v-for="(p, i) in panduan.periksa" :key="i">{{ p }}</li>
          </ul>
          <!-- Alasan dari backend: untuk admin/IT, kecil di bawah penjelasan petugas. -->
          <p v-if="k.tes.value?.error_message" class="detail-teknis">
            <span class="label-teknis">Detail teknis</span>
            <span class="isi-teknis">{{ k.tes.value.error_message }}</span>
          </p>
        </div>
      </section>

      <section v-else-if="tampilan === 'dibatalkan'" class="hasil h-dibatalkan">
        <CircleSlash :size="44" class="ikon-hasil" aria-hidden="true" />
        <div>
          <h3 ref="judulHasil" tabindex="-1">Tes dibatalkan</h3>
          <p>{{ nama }} tetap tersimpan. Tekan Hubungkan di daftar alat kapan saja untuk mencoba lagi.</p>
        </div>
      </section>

      <section v-else-if="tampilan === 'galat'" class="hasil" :class="tesLain ? 'h-info' : 'h-gagal'">
        <Hourglass v-if="tesLain" :size="44" class="ikon-hasil" aria-hidden="true" />
        <CircleX v-else :size="44" class="ikon-hasil" aria-hidden="true" />
        <div>
          <h3 ref="judulHasil" tabindex="-1">{{ tesLain ? 'Tes lain sedang berjalan' : 'Tes koneksi tidak dapat dijalankan' }}</h3>
          <p>{{ k.galat.value?.pesan }}</p>
        </div>
      </section>

      <p v-if="k.galatBatal.value" class="galat-batal" role="alert">{{ k.galatBatal.value }}</p>

      <footer class="tombol">
        <template v-if="berjalan">
          <NButton :loading="k.membatalkan.value" :disabled="k.memulai.value" @click="batalkan">Batalkan</NButton>
        </template>
        <template v-else-if="tampilan === 'berhasil' || tampilan === 'siap'">
          <NButton :aria-expanded="lihatLog" aria-controls="log-tes-koneksi" @click="lihatLog = !lihatLog">
            {{ lihatLog ? 'Sembunyikan log' : 'Lihat log' }}
          </NButton>
          <NButton type="primary" @click="tutup">Selesai</NButton>
        </template>
        <template v-else-if="tampilan === 'gagal'">
          <NButton v-if="k.tes.value?.log.length" quaternary :aria-expanded="lihatLog" aria-controls="log-tes-koneksi" @click="lihatLog = !lihatLog">
            {{ lihatLog ? 'Sembunyikan log' : 'Lihat log' }}
          </NButton>
          <template v-if="panduan.cobaLagi">
            <NButton v-if="bolehUbah" @click="ubahPengaturan">Ubah pengaturan</NButton>
            <NButton type="primary" @click="cobaLagi">Coba lagi</NButton>
          </template>
          <NButton v-else type="primary" @click="tutup">Tutup</NButton>
        </template>
        <template v-else-if="tampilan === 'galat'">
          <NButton :type="tesLain ? 'primary' : 'default'" @click="tutup">Tutup</NButton>
          <NButton v-if="!tesLain" type="primary" @click="cobaLagi">Coba lagi</NButton>
        </template>
        <template v-else>
          <NButton @click="tutup">Tutup</NButton>
          <NButton type="primary" @click="cobaLagi">Hubungkan lagi</NButton>
        </template>
      </footer>
    </div>
  </NModal>
</template>

<style scoped>
.dialog-koneksi {
  width: min(680px, calc(100vw - 1rem)); max-height: calc(100vh - 1rem); overflow-y: auto; padding: 1rem 1.3rem 1.1rem;
  background: var(--surface); border-radius: 6px; box-shadow: 0 18px 50px rgba(29, 43, 42, 0.35);
}
.kepala { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; margin-bottom: 0.8rem; }
.kepala h2 { font-size: 1.2rem; }
.kepala h2:focus { outline: none; }
.kepala h2:focus-visible { outline: 2px solid var(--steel); outline-offset: 2px; }
.kepala p { margin: 0.2rem 0 0; font-size: 0.9rem; }
.tutup {
  display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; flex: none;
  background: none; border: 1px solid transparent; border-radius: 4px; color: var(--ink-2); cursor: pointer;
}
.tutup:hover { border-color: var(--rule); }

/* ---------------------------------------------------------------- ilustrasi */
.ilustrasi {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(70px, 1.1fr) minmax(0, 1fr); align-items: center; gap: 0.4rem;
  padding: 0.9rem 0.7rem; background: var(--page); border-radius: 6px; margin-bottom: 0.9rem;
}
.ujung {
  display: flex; flex-direction: column; align-items: center; gap: 0.15rem; text-align: center; min-width: 0;
  padding: 0.6rem 0.4rem; background: var(--surface); border: 1px solid var(--rule); border-radius: 6px;
}
.ujung strong { font-size: 0.92rem; overflow-wrap: anywhere; }
.ujung .kode { font-size: 0.8rem; color: var(--ink-2); overflow-wrap: anywhere; }
.denyut { animation: denyut 1.6s ease-in-out infinite; }
@keyframes denyut { 0%, 100% { box-shadow: 0 0 0 0 rgba(31, 95, 139, 0.35); } 50% { box-shadow: 0 0 0 7px rgba(31, 95, 139, 0); } }
.jalur { position: relative; height: 56px; }
.garis { position: absolute; left: 0; right: 0; top: 20px; border-top: 2px dashed var(--steel); }
.titik {
  position: absolute; top: 16px; width: 10px; height: 10px; margin-left: -5px; border-radius: 50%; background: var(--steel);
  animation: ke-kanan 1.8s linear infinite;
}
.titik.tunda { animation-delay: 0.9s; }
.titik.ke-kiri { background: var(--good); animation-name: ke-kiri; animation-delay: 0.45s; }
@keyframes ke-kanan { from { left: 0; } to { left: 100%; } }
@keyframes ke-kiri { from { left: 100%; } to { left: 0; } }
.tanda {
  position: absolute; left: 50%; top: 9px; transform: translateX(-50%); width: 24px; height: 24px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center; color: #fff; background: var(--ink-3);
}
.label-jalur { position: absolute; left: 0; right: 0; top: 36px; text-align: center; font-size: 0.78rem; color: var(--ink-2); font-weight: 700; }
.h-berhasil .garis { border-top-style: solid; border-color: var(--good); }
.h-berhasil .tanda { background: var(--good); }
.h-siap .garis { border-color: var(--warning); }
.h-siap .tanda { background: var(--warning-ink); }
.h-gagal .garis, .h-galat .garis { border-color: var(--critical); }
.h-gagal .tanda, .h-galat .tanda { background: var(--critical); }
.h-dibatalkan .garis { border-color: var(--ink-3); }
.h-info .garis { border-color: var(--steel); }
.h-info .tanda { background: var(--steel); }

/* ---------------------------------------------------------------- langkah */
.langkah { list-style: none; margin: 0 0 0.8rem; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
.langkah li { display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; align-items: center; gap: 0.5rem; padding: 0.35rem 0.5rem; border-radius: 4px; }
.latensi { margin-left: 0.5rem; }
.status-langkah { font-size: 0.82rem; font-weight: 700; white-space: nowrap; }
.s-menunggu { color: var(--ink-3); }
.s-berjalan { background: var(--steel-bg); color: var(--ink); }
.s-berjalan .ikon, .s-berjalan .status-langkah { color: var(--steel); }
.s-berjalan .ikon { animation: putar 1s linear infinite; }
@keyframes putar { to { transform: rotate(360deg); } }
.s-selesai .ikon, .s-selesai .status-langkah { color: var(--good); }
.s-gagal { background: var(--critical-bg); }
.s-gagal .ikon, .s-gagal .status-langkah { color: var(--critical); }
.s-dibatalkan .ikon, .s-dibatalkan .status-langkah { color: var(--ink-3); }

/* ---------------------------------------------------------------- log */
.log {
  font-family: var(--mono); font-size: 0.8rem; background: var(--surface); border: 1px solid var(--rule); border-radius: 4px;
  padding: 0.5rem 0.6rem; max-height: 9.5rem; overflow-y: auto; margin-bottom: 0.8rem;
}
.log p { margin: 0.1rem 0; overflow-wrap: anywhere; }
.waktu { color: var(--ink-3); margin-right: 0.4rem; }

/* ---------------------------------------------------------------- hasil */
.hasil { display: grid; grid-template-columns: 48px minmax(0, 1fr); gap: 0.8rem; padding: 0.9rem 1rem; border-radius: 6px; margin-bottom: 0.8rem; }
.hasil h3 { font-size: 1.1rem; margin-bottom: 0.3rem; }
.hasil h3:focus { outline: none; }
.hasil h3:focus-visible { outline: 2px solid var(--steel); outline-offset: 2px; }
.hasil p { margin: 0.2rem 0; }
.h-berhasil.hasil { background: var(--good-bg); }
.h-berhasil .ikon-hasil, .h-berhasil h3 { color: var(--good); }
.h-siap.hasil { background: var(--warning-bg); border-left: 4px solid var(--warning); }
.h-siap .ikon-hasil, .h-siap h3 { color: var(--warning-ink); }
.h-gagal.hasil { background: var(--critical-bg); }
.h-gagal .ikon-hasil, .h-gagal h3 { color: var(--critical); }
.h-dibatalkan.hasil { background: var(--page); }
.h-info.hasil { background: var(--steel-bg); }
.h-info .ikon-hasil, .h-info h3 { color: var(--steel); }
.h-dibatalkan .ikon-hasil { color: var(--ink-3); }
.judul-daftar { font-weight: 700; margin-top: 0.6rem !important; }
.detail-teknis {
  margin-top: 0.7rem !important; padding-top: 0.5rem; border-top: 1px solid rgba(201, 51, 52, 0.25);
  font-size: 0.8rem; color: var(--ink-2); overflow-wrap: anywhere;
}
.label-teknis { display: block; font-weight: 700; color: var(--ink-2); }
.periksa { margin: 0.2rem 0 0; padding-left: 1.2rem; }
.periksa li { margin: 0.15rem 0; }
.rincian { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 0.2rem 0.9rem; margin: 0.6rem 0 0; }
.rincian dt { color: var(--ink-2); }
.rincian dd { margin: 0; overflow-wrap: anywhere; }
.galat-batal { color: var(--critical); background: var(--critical-bg); padding: 0.5rem 0.7rem; border-radius: 4px; margin: 0 0 0.8rem; }
.tombol { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 0.5rem; border-top: 1px solid var(--rule); padding-top: 0.8rem; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

@media (max-width: 520px) {
  .dialog-koneksi { padding: 0.8rem 0.9rem; }
  .ilustrasi { grid-template-columns: minmax(0, 1fr) 56px minmax(0, 1fr); padding: 0.6rem 0.4rem; }
  .ujung :deep(svg) { width: 60px; height: 48px; }
  .ujung { padding: 0.5rem 0.25rem; }
  .ujung .kode { font-size: 0.68rem; letter-spacing: 0; }
  .hasil { grid-template-columns: 1fr; }
  .ikon-hasil { width: 32px; height: 32px; }
}
/* Gerak hanya penanda proses: dimatikan saat prefers-reduced-motion. Langkah tetap berganti (teks dan ikon). */
@media (prefers-reduced-motion: reduce) {
  .denyut, .titik, .s-berjalan .ikon { animation: none; }
  .titik.ke-kanan { left: 30%; }
  .titik.tunda { left: 55%; }
  .titik.ke-kiri { left: 75%; }
}
</style>
