<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NButton, NModal } from 'naive-ui'
import { ClipboardPen, Minimize2, Phone, Siren, TriangleAlert, VolumeX } from 'lucide-vue-next'
import type { CriticalReportBody } from '@/api/types'
import { jam, tanggal } from '@/lib/format'
import HandleForm from './HandleForm.vue'
import { batasKritis, jamBerjalan, type ButirAlarm } from './logika'

/**
 * Panel merah nilai kritis. Tidak bisa ditutup dengan Esc, klik di luar, atau tombol silang:
 * hanya hilang setelah semua kasus di antrean ditangani. Formulir laporan boleh diperkecil sementara,
 * tetapi hanya bila tidak ada alarm yang sedang berbunyi.
 */
const props = defineProps<{
  antrean: ButirAlarm[]
  kini: number
  berbunyi: boolean
  sibuk: boolean
  galat: string
  /** Banner aktivasi suara tertutup lapisan modal, jadi modal punya tombolnya sendiri. */
  suaraAktif: boolean
  /** false saat diperkecil. Isi tetap terpasang (display-directive="show") agar isian formulir tidak hilang. */
  tampil: boolean
}>()
const emit = defineEmits<{ tangani: [ButirAlarm]; simpan: [number, CriticalReportBody]; perkecil: []; aktifkanSuara: [] }>()

const dipilih = ref<number | null>(null)
// Pilihan petugas dipertahankan selama kasusnya masih di antrean; selain itu ikut butir teratas.
const aktif = computed(() => props.antrean.find((b) => b.kasus.id === dipilih.value) ?? props.antrean[0] ?? null)
watch(() => props.antrean.map((b) => `${b.kasus.id}:${b.jenis}`).join(), () => {
  if (!props.antrean.some((b) => b.kasus.id === dipilih.value)) dipilih.value = null
})
const bolehPerkecil = computed(() => !props.berbunyi && props.antrean.every((b) => b.jenis === 'lapor'))

const JUDUL = { baru: 'Nilai kritis baru', eskalasi: 'Eskalasi: belum ada validasi dokter', lapor: 'Catat laporan nilai kritis' }
const waktuHasil = (iso: string) => `${jam(iso)}, ${tanggal(iso)}`
</script>

<template>
  <NModal :show="tampil && antrean.length > 0 && !!aktif" display-directive="show" :mask-closable="false" :close-on-esc="false" :auto-focus="true" :block-scroll="true">
    <div v-if="aktif" class="panel-kritis" :class="{ berbunyi }" role="alertdialog" aria-modal="true"
      aria-labelledby="judul-kritis" aria-describedby="isi-kritis">
      <header class="kepala">
        <component :is="aktif.jenis === 'eskalasi' ? TriangleAlert : aktif.jenis === 'baru' ? Siren : ClipboardPen"
          class="ikon" :size="26" aria-hidden="true" />
        <div class="judul">
          <h2 id="judul-kritis">{{ JUDUL[aktif.jenis] }}</h2>
          <p v-if="antrean.length > 1">{{ antrean.length }} kasus menunggu. Tangani satu per satu.</p>
        </div>
        <div class="timer" :aria-label="`Berjalan sejak hasil keluar: ${jamBerjalan(aktif.kasus.resulted_at, kini)}`">
          <span>Berjalan</span>
          <strong class="kode">{{ jamBerjalan(aktif.kasus.resulted_at, kini) }}</strong>
        </div>
      </header>

      <p v-if="!suaraAktif" class="bisu">
        <VolumeX :size="16" aria-hidden="true" /> Suara alarm belum aktif di PC ini.
        <button type="button" @click="emit('aktifkanSuara')">Aktifkan suara</button>
      </p>

      <nav v-if="antrean.length > 1" class="antrean" aria-label="Antrean nilai kritis">
        <button v-for="b in antrean" :key="b.kasus.id" type="button" class="butir" :class="[b.jenis, { pilih: b === aktif }]"
          :aria-current="b === aktif ? 'true' : undefined" @click="dipilih = b.kasus.id">
          <component :is="b.jenis === 'eskalasi' ? TriangleAlert : b.jenis === 'baru' ? Siren : ClipboardPen" :size="15" aria-hidden="true" />
          <span>{{ b.kasus.parameter }}, {{ b.kasus.patient.name }}</span>
          <small>{{ b.jenis === 'eskalasi' ? 'Eskalasi' : b.jenis === 'baru' ? 'Baru' : 'Belum dilaporkan' }}</small>
        </button>
      </nav>

      <section id="isi-kritis" class="kasus">
        <div class="pasien">
          <strong class="nama">{{ aktif.kasus.patient.name }}</strong>
          <span>No. RM <span class="kode">{{ aktif.kasus.patient.mrn }}</span></span>
          <span>{{ aktif.kasus.patient.ward }}</span>
        </div>
        <div class="nilai">
          <span class="parameter">{{ aktif.kasus.parameter }}</span>
          <span class="angka kode">{{ aktif.kasus.value }}</span>
          <span class="satuan kode">{{ aktif.kasus.unit }}</span>
          <span class="tanda"><Siren :size="15" aria-hidden="true" /> KRITIS</span>
        </div>
        <dl class="rincian">
          <div><dt>Batas kritis</dt><dd class="kode">{{ batasKritis(aktif.kasus) }}</dd></div>
          <div><dt>Hasil keluar</dt><dd>{{ waktuHasil(aktif.kasus.resulted_at) }}</dd></div>
          <div v-if="aktif.kasus.handled_at"><dt>Ditangani</dt><dd>{{ jam(aktif.kasus.handled_at) }}</dd></div>
        </dl>
      </section>

      <section v-if="aktif.jenis === 'eskalasi'" class="arahan">
        <Phone :size="18" aria-hidden="true" />
        <p>Batas validasi dokter lewat
          <template v-if="aktif.kasus.escalation_due_at">pukul {{ jam(aktif.kasus.escalation_due_at) }}</template>.
          Sistem sudah mengirim WhatsApp ke dokter PK cadangan. <strong>Hubungi dokter PK lewat telepon sekarang.</strong></p>
      </section>

      <p v-if="galat" class="galat" role="alert">{{ galat }}</p>

      <footer v-if="aktif.jenis !== 'lapor'" class="kaki">
        <NButton type="error" size="large" class="tangani" :loading="sibuk" :disabled="sibuk" @click="emit('tangani', aktif)">
          Tangani
        </NButton>
        <p class="redup">{{ aktif.jenis === 'eskalasi'
          ? 'Tekan setelah Anda menelepon dokter PK. Kasus tetap tercatat sebagai eskalasi sampai dokter memvalidasi.'
          : 'Suara berhenti setelah semua kasus baru ditangani.' }}</p>
      </footer>
      <div v-else class="form-wadah">
        <HandleForm :key="aktif.kasus.id" :kasus="aktif.kasus" :sibuk="sibuk" @simpan="(b) => emit('simpan', aktif!.kasus.id, b)" />
        <button v-if="bolehPerkecil" type="button" class="perkecil" @click="emit('perkecil')">
          <Minimize2 :size="15" aria-hidden="true" /> Perkecil dan lanjutkan nanti
        </button>
      </div>
    </div>
  </NModal>
</template>

<style scoped>
.panel-kritis {
  width: min(760px, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); overflow-y: auto;
  background: var(--surface); border-radius: 6px; border: 3px solid var(--critical); border-top-width: 10px;
  box-shadow: 0 18px 50px rgba(29, 43, 42, 0.35);
}
/* Alarm visual: denyut garis luar selama suara berbunyi. Dengan prefers-reduced-motion, animasi dimatikan
   global (tokens.css) dan garis merah tebal tetap ada tanpa kedip. */
.panel-kritis.berbunyi { animation: denyut 1.6s ease-in-out infinite; }
@keyframes denyut {
  0%, 100% { box-shadow: 0 0 0 0 rgba(201, 51, 52, 0.55), 0 18px 50px rgba(29, 43, 42, 0.35); }
  50% { box-shadow: 0 0 0 12px rgba(201, 51, 52, 0), 0 18px 50px rgba(29, 43, 42, 0.35); }
}
.kepala { display: flex; align-items: center; gap: 0.75rem; padding: 0.9rem 1.2rem; background: var(--critical-bg); }
.ikon { flex: none; color: var(--critical); }
.judul { flex: 1; min-width: 0; }
.judul h2 { font-size: 1.25rem; font-weight: 900; color: #a42526; }
.judul p { margin: 0.15rem 0 0; color: var(--ink-2); font-size: 0.9rem; }
.timer { display: grid; text-align: right; line-height: 1.15; }
.timer span { font-size: 0.78rem; color: var(--ink-2); }
.timer strong { font-size: 1.5rem; color: #a42526; }

.bisu { display: flex; align-items: center; gap: 0.45rem; margin: 0; padding: 0.45rem 1.2rem; font-size: 0.88rem;
  background: var(--warning-bg); color: var(--warning-ink); border-bottom: 1px solid #f1d38a; }
.bisu button { min-height: 32px; padding: 0 0.6rem; font: inherit; font-weight: 700; color: var(--warning-ink); background: var(--surface);
  border: 1px solid var(--warning); border-radius: 4px; cursor: pointer; }
.antrean { display: flex; gap: 0.4rem; flex-wrap: wrap; padding: 0.6rem 1.2rem; border-bottom: 1px solid var(--rule); }
.butir {
  display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.35rem 0.6rem; min-height: 36px; font: inherit; font-size: 0.86rem;
  background: var(--surface); border: 1px solid var(--rule); border-radius: 4px; cursor: pointer; color: var(--ink);
}
.butir small { color: var(--ink-3); }
.butir.baru, .butir.eskalasi { border-color: #f1b2b2; }
.butir.baru svg, .butir.eskalasi svg { color: var(--critical); }
.butir.pilih { border-color: var(--critical); box-shadow: inset 0 0 0 1px var(--critical); font-weight: 700; }

.kasus { padding: 1rem 1.2rem 0.6rem; display: grid; gap: 0.7rem; }
.pasien { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.3rem 1.1rem; color: var(--ink-2); }
.nama { font-size: 1.15rem; color: var(--ink); }
.nilai { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.25rem 0.7rem; }
.parameter { font-size: 1.1rem; font-weight: 700; }
.angka { font-size: 2.6rem; font-weight: 700; color: #a42526; line-height: 1; }
.satuan { font-size: 1.05rem; color: var(--ink-2); }
.tanda {
  display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.1rem 0.45rem; border-radius: 3px;
  background: var(--critical); color: #fff; font-weight: 900; font-size: 0.82rem; align-self: center;
}
.rincian { display: flex; flex-wrap: wrap; gap: 0.4rem 1.6rem; margin: 0; }
.rincian div { display: grid; }
.rincian dt { font-size: 0.8rem; color: var(--ink-3); }
.rincian dd { margin: 0; font-weight: 700; }

.arahan { display: flex; gap: 0.6rem; align-items: flex-start; margin: 0.2rem 1.2rem 0.6rem; padding: 0.7rem 0.8rem;
  background: var(--warning-bg); border-left: 4px solid var(--warning); border-radius: 4px; }
.arahan svg { flex: none; color: var(--warning-ink); margin-top: 2px; }
.arahan p { margin: 0; }

.galat { margin: 0.2rem 1.2rem; color: var(--critical); font-weight: 700; }
.kaki { display: flex; align-items: center; gap: 1rem; padding: 0.8rem 1.2rem 1.1rem; }
.kaki p { margin: 0; font-size: 0.88rem; }
.tangani { min-width: 180px; font-weight: 900; }
.form-wadah { padding: 0.4rem 1.2rem 1.1rem; border-top: 1px solid var(--rule); }
.perkecil {
  display: inline-flex; align-items: center; gap: 0.35rem; margin-top: 0.6rem; padding: 0.3rem 0; background: none; border: 0;
  color: var(--steel); font: inherit; font-size: 0.88rem; cursor: pointer; text-decoration: underline;
}
</style>
