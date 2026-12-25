<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue'
import { CircleCheck, FlaskConical, OctagonAlert, RotateCw, ServerOff, TriangleAlert, Unplug } from 'lucide-vue-next'
import { jam } from '@/lib/format'
import GalatBagian from './GalatBagian.vue'
import type { ItemTindakan, JenisTindakan } from './logika'
import type { IsiBanner } from './sinyal'

/**
 * "Perlu tindakan sekarang": daftar urut prioritas (lihat itemPerluTindakan), atau satu kotak hijau bila tidak ada.
 * Status selalu ikon + teks + warna. Perubahan isi diumumkan lewat aria-live="polite" (tidak saat pertama dimuat).
 *
 * status: memuat (pertama kali, belum ada data) → kerangka seukuran isi; galat (belum ada data) → pesan + Coba lagi;
 * siap → isi. Pembaruan di latar yang gagal tidak mengosongkan isi: `gagalPerbarui` menambah keterangan kecil.
 */
const props = defineProps<{
  item: ItemTindakan[]
  status: 'memuat' | 'galat' | 'siap'
  pesanGalat: string
  gagalPerbarui: boolean
  terakhir: Date | null
}>()
const emit = defineEmits<{ cobaLagi: [] }>()

const IKON: Record<JenisTindakan, Component> = {
  kritis_terlambat: OctagonAlert, kritis: TriangleAlert, layanan_mati: ServerOff, alat_terputus: Unplug, qc: FlaskConical,
}
/** Item yang menggantikan butir banner eskalasi global di halaman ini (sinyal.ts, TEMPAT_DI_DASHBOARD). */
const ISI_BANNER: Partial<Record<JenisTindakan, IsiBanner>> = { kritis_terlambat: 'kritis_terlambat', layanan_mati: 'layanan_alat_mati' }

// ------------------------------------------------------------------ pengumuman pembaca layar
const pengumuman = ref('')
const tanda = computed(() => (props.status === 'siap' ? props.item.map((i) => `${i.jenis}|${i.judul}`).join('\n') : null))
let sebelumnya: string | null = null
watch(tanda, (baru) => {
  if (baru === null) return
  if (sebelumnya !== null && baru !== sebelumnya) {
    pengumuman.value = props.item.length
      ? `Perlu tindakan diperbarui: ${props.item.length} hal. ${props.item.map((i) => i.judul).join('. ')}.`
      : 'Perlu tindakan diperbarui: tidak ada yang perlu ditindak.'
  }
  sebelumnya = baru
}, { immediate: true })
</script>

<template>
  <section class="panel perlu" aria-labelledby="judul-perlu-tindakan" :aria-busy="status === 'memuat' ? 'true' : 'false'">
    <h2 id="judul-perlu-tindakan">Perlu tindakan sekarang</h2>
    <p class="sr" aria-live="polite">{{ pengumuman }}</p>

    <template v-if="status === 'memuat'">
      <p class="sr">Memuat data.</p>
      <div class="kerangka-muat" aria-hidden="true"><span /><span /></div>
    </template>

    <GalatBagian v-else-if="status === 'galat'" :pesan="pesanGalat" @coba-lagi="emit('cobaLagi')" />

    <template v-else>
      <div v-if="!item.length" class="aman">
        <CircleCheck class="ikon" :size="24" aria-hidden="true" />
        <div>
          <p class="judul-aman">Tidak ada yang perlu ditindak</p>
          <p>Nilai kritis sudah dilaporkan, layanan interfacing dan alat tersambung, dan QC hari ini sudah diinput.</p>
        </div>
      </div>
      <ul v-else class="daftar">
        <li v-for="i in item" :key="i.jenis" class="item" :class="i.nada" :data-jenis="i.jenis" :data-isi-banner="ISI_BANNER[i.jenis]">
          <component :is="IKON[i.jenis]" class="ikon" :size="22" aria-hidden="true" />
          <div class="isi">
            <h3>{{ i.judul }}</h3>
            <p v-for="k in i.keterangan" :key="k">{{ k }}</p>
            <p v-if="i.detailTersedia === false" class="tanpa-detail">Detail belum tersedia.</p>
            <ul v-if="i.daftar.length" class="rincian">
              <li v-for="d in i.daftar" :key="d">{{ d }}</li>
            </ul>
          </div>
          <RouterLink v-if="i.aksi" :to="i.aksi.ke" class="dasbor-tombol" :class="{ utama: i.aksi.utama }">{{ i.aksi.label }}</RouterLink>
        </li>
      </ul>
      <div v-if="gagalPerbarui" class="catatan-galat">
        <p>Gagal memperbarui. Menampilkan data pukul {{ terakhir ? jam(terakhir.toISOString()) : '-' }}.</p>
        <button type="button" class="dasbor-tombol" @click="emit('cobaLagi')"><RotateCw :size="16" aria-hidden="true" />Coba lagi</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.perlu { padding: 1rem 1.1rem 1.1rem; margin-bottom: 1.25rem; }
h2 { margin-bottom: 0.75rem; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; margin: 0; }

.daftar { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
.item {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; gap: 0.25rem 0.8rem;
  padding: 0.75rem 0.9rem; border: 1px solid var(--rule); border-left-width: 4px; border-radius: 6px; background: var(--surface);
}
.item.peringatan { border-left-color: var(--warning); }
.item.peringatan .ikon { color: var(--warning-ink); }
/* Nilai kritis belum lewat batas: garis dan ikon merah, latar tetap putih (tidak merah penuh). */
.item[data-jenis='kritis'] { border-left-color: var(--critical); }
.item[data-jenis='kritis'] .ikon { color: var(--critical); }
/* Nilai kritis lewat batas (nada kritis): latar merah penuh. */
.item.kritis { background: var(--critical-bg); border-color: var(--critical); }
.item.kritis .ikon, .item.kritis h3 { color: var(--critical); }
.ikon { flex: none; margin-top: 0.1rem; }
.isi { min-width: 0; }
h3 { font-size: 1rem; font-weight: 900; }
.isi p { margin: 0.2rem 0 0; color: var(--ink-2); }
.item.kritis .isi p { color: var(--ink); }
.tanpa-detail { font-style: italic; }
.rincian { margin: 0.35rem 0 0; padding-left: 1.1rem; color: var(--ink); }
.rincian li + li { margin-top: 0.15rem; }
.item > .dasbor-tombol { align-self: center; }

.aman {
  display: flex; gap: 0.8rem; align-items: flex-start; padding: 0.9rem 1rem; border-radius: 6px;
  background: var(--good-bg); border-left: 4px solid var(--good);
}
.aman .ikon { color: var(--good); }
.aman p { margin: 0.15rem 0 0; color: var(--ink); }
.aman .judul-aman { margin: 0; font-weight: 900; color: var(--good); font-size: 1.05rem; }

.catatan-galat { display: flex; align-items: center; gap: 0.6rem 1rem; flex-wrap: wrap; margin-top: 0.75rem; color: var(--ink-2); }
.catatan-galat p { margin: 0; }

.kerangka-muat { display: flex; flex-direction: column; gap: 0.5rem; }
.kerangka-muat span { display: block; height: 76px; border-radius: 6px; background: var(--rule-2); }
</style>
