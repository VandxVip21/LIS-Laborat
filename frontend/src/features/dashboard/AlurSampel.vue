<script setup lang="ts">
import { computed } from 'vue'
import { ChevronRight, TrendingUp } from 'lucide-vue-next'
import type { LaporanDashboard } from '@/api/dashboard'
import type { Peran } from '@/api/tipe'
import GalatBagian from './GalatBagian.vue'
import { barisKecilAlur, tahapAlur } from './logika'

/**
 * "Alur sampel, yang belum selesai": lima tahap berurutan, tahap dengan antrean terbanyak ditandai (ikon + teks),
 * tahap tanpa antrean pudar dengan "tidak ada antrean". Tahap yang halamannya tidak boleh dibuka peran ini tampil
 * sebagai teks biasa. Di bawahnya baris kecil: tabung ditolak, revisi belum disampaikan, pasien order kemarin.
 */
const props = defineProps<{
  laporan: LaporanDashboard | null
  status: 'memuat' | 'galat' | 'siap'
  pesanGalat: string
  peran: Peran
  /** Hitungan dari panel "Pasien belum selesai" selama backend belum mengirim angkanya. */
  cadanganKemarin: number | null
}>()
const emit = defineEmits<{ cobaLagi: [] }>()

const tahap = computed(() => (props.laporan ? tahapAlur(props.laporan.antrean, props.peran) : []))
const kecil = computed(() => (props.laporan ? barisKecilAlur(props.laporan, props.peran, props.cadanganKemarin) : []))

/** Lompat ke panel serah terima di halaman ini dan pindahkan fokus ke sana (pengguna keyboard dan pembaca layar). */
function lompat(e: MouseEvent, jangkar: string) {
  const sasaran = document.querySelector<HTMLElement>(jangkar)
  if (!sasaran) return
  e.preventDefault()
  sasaran.scrollIntoView?.({ block: 'start' })
  sasaran.focus({ preventScroll: true })
}
</script>

<template>
  <section class="panel alur-sampel" aria-labelledby="judul-alur" :aria-busy="status === 'memuat' ? 'true' : 'false'">
    <h2 id="judul-alur">Alur sampel, yang belum selesai</h2>

    <template v-if="status === 'memuat'">
      <p class="sr">Memuat data.</p>
      <div class="kerangka-muat" aria-hidden="true"><span v-for="i in 5" :key="i" /></div>
    </template>

    <GalatBagian v-else-if="status === 'galat'" :pesan="pesanGalat" @coba-lagi="emit('cobaLagi')" />

    <template v-else>
      <ol class="alur">
        <li v-for="(t, i) in tahap" :key="t.kunci" class="tahap" :class="{ terbanyak: t.terbanyak, kosong: t.kosong }"
          :data-tahap="t.kunci">
          <RouterLink v-if="t.ke" :to="t.ke" class="isi-tahap tautan">
            <span class="label">{{ t.label }}</span>
            <span class="jumlah"><strong>{{ t.jumlah }}</strong> <span v-if="!t.kosong">{{ t.satuan }}</span></span>
            <span v-if="t.terbanyak" class="tanda"><TrendingUp :size="16" aria-hidden="true" />antrean terbanyak</span>
            <span v-else-if="t.kosong" class="tanda">tidak ada antrean</span>
            <span class="buka">Buka daftar<ChevronRight :size="14" aria-hidden="true" /></span>
          </RouterLink>
          <div v-else class="isi-tahap">
            <span class="label">{{ t.label }}</span>
            <span class="jumlah"><strong>{{ t.jumlah }}</strong> <span v-if="!t.kosong">{{ t.satuan }}</span></span>
            <span v-if="t.terbanyak" class="tanda"><TrendingUp :size="16" aria-hidden="true" />antrean terbanyak</span>
            <span v-else-if="t.kosong" class="tanda">tidak ada antrean</span>
          </div>
          <ChevronRight v-if="i < tahap.length - 1" class="panah" :size="20" aria-hidden="true" />
        </li>
      </ol>

      <ul class="baris-kecil">
        <li v-for="b in kecil" :key="b.kunci" :data-isi-banner="b.isiBanner && b.jumlah ? b.isiBanner : undefined">
          <RouterLink v-if="b.tujuan && 'ke' in b.tujuan" :to="b.tujuan.ke" class="tautan-kecil">
            <span>{{ b.label }}</span> <strong>{{ b.jumlah ?? 'lihat daftar' }}</strong>
          </RouterLink>
          <a v-else-if="b.tujuan" :href="b.tujuan.jangkar" class="tautan-kecil" @click="lompat($event, b.tujuan.jangkar)">
            <span>{{ b.label }}</span> <strong>{{ b.jumlah ?? 'lihat daftar' }}</strong>
          </a>
          <span v-else class="tautan-kecil teks"><span>{{ b.label }}</span> <strong>{{ b.jumlah ?? '-' }}</strong></span>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.alur-sampel { padding: 1rem 1.1rem 1.1rem; margin-bottom: 1.25rem; }
h2 { margin-bottom: 0.75rem; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; margin: 0; }

.alur { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0 1.6rem; }
.tahap { position: relative; display: flex; }
.isi-tahap {
  flex: 1; display: flex; flex-direction: column; gap: 0.15rem; min-height: 44px; padding: 0.6rem 0.75rem;
  border: 1px solid var(--rule); border-radius: 6px; background: var(--surface); color: var(--ink); text-decoration: none;
}
/*
 * Tahap yang bisa dibuka terlihat bisa diklik tanpa hover: penanda tetap "Buka daftar" di bawah kotak.
 * Hover: garis steel menebal dan penanda bergaris bawah. Fokus keyboard: garis tepi 3px di luar kotak.
 * Tahap teks biasa (peran tanpa akses halamannya) tidak punya penanda dan tidak berubah saat hover.
 */
.isi-tahap.tautan:hover { border-color: var(--steel); background: var(--steel-bg); box-shadow: 0 0 0 1px var(--steel); }
.isi-tahap.tautan:focus-visible { outline: 3px solid var(--steel); outline-offset: 2px; }
.buka {
  margin-top: auto; padding-top: 0.35rem; display: inline-flex; align-items: center; gap: 0.1rem;
  font-size: 0.82rem; font-weight: 700; color: var(--steel);
}
.buka svg { flex-shrink: 0; }
.isi-tahap.tautan:hover .buka, .isi-tahap.tautan:focus-visible .buka { text-decoration: underline; text-underline-offset: 3px; }
.label { font-weight: 700; line-height: 1.25; }
.jumlah { color: var(--ink-2); }
.jumlah strong { font-size: 1.6rem; line-height: 1.1; color: var(--ink); font-variant-numeric: tabular-nums; }
.tanda { display: inline-flex; align-items: flex-start; gap: 0.3rem; font-size: 0.86rem; font-weight: 700; line-height: 1.25; }
/* Saat kolom sempit dan teks turun baris, ikon tetap sejajar baris pertama. */
.tanda svg { flex-shrink: 0; margin-top: 0.05rem; }
/* Antrean terbanyak: garis dan teks warna steel, ditambah ikon dan teks (tidak hanya warna). */
.terbanyak .isi-tahap { border: 2px solid var(--steel); background: var(--steel-bg); }
.terbanyak .tanda { color: var(--steel); }
/* Tanpa antrean: pudar lewat warna teks yang tetap kontras ≥ 4,5:1 dan garis putus-putus, bukan transparansi. */
.kosong .isi-tahap { border-style: dashed; background: var(--page); color: var(--ink-3); }
.kosong .jumlah strong, .kosong .jumlah, .kosong .tanda { color: var(--ink-3); font-weight: 400; }
.panah { position: absolute; right: -1.45rem; top: 50%; transform: translateY(-50%); color: var(--ink-3); }

.baris-kecil { list-style: none; margin: 0.8rem 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.4rem 1.5rem; }
.tautan-kecil {
  display: inline-flex; align-items: center; gap: 0.4rem; min-height: 44px; color: var(--ink-2); text-decoration: none;
}
a.tautan-kecil strong { color: var(--steel); text-decoration: underline; text-underline-offset: 3px; }
a.tautan-kecil:hover strong { text-decoration-thickness: 2px; }
.tautan-kecil strong { color: var(--ink); font-variant-numeric: tabular-nums; }

.kerangka-muat { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1.6rem; }
.kerangka-muat span { display: block; height: 88px; border-radius: 6px; background: var(--rule-2); }
</style>
