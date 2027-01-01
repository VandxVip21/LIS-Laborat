<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { routeLocationKey } from 'vue-router'
import { jumlahMuat, type ButirNotifikasi } from './jalurNotifikasi'

/**
 * Satu baris notifikasi global (audit tata letak T-01). Chip yang tidak muat disembunyikan dan dihitung di tombol
 * "+N lainnya", yang membuka daftar lengkap berisi kalimat utuh semua butir. Tidak ada tombol tutup: butir hilang
 * bila masalahnya selesai, sama seperti banner sebelumnya.
 *
 * Lebar chip diukur dari salinan tak terlihat (`.ukur`, aria-hidden) supaya chip yang sedang disembunyikan tetap
 * bisa diukur. Diukur ulang saat lebar wadah atau isi salinan berubah (ResizeObserver; juga saat font selesai dimuat).
 */
const props = defineProps<{ butir: ButirNotifikasi[] }>()

const wadah = ref<HTMLElement | null>(null)
const ukur = ref<HTMLElement | null>(null)
const tombolLainnya = ref<HTMLButtonElement | null>(null)
const muat = ref(Number.POSITIVE_INFINITY)
const terlihat = computed(() => Math.min(muat.value, props.butir.length))
const sisa = computed(() => props.butir.length - terlihat.value)
const buka = ref(false)

function hitung() {
  const w = wadah.value
  const u = ukur.value
  if (!w || !u) return
  const chip = [...u.querySelectorAll<HTMLElement>('[data-ukur="chip"]')].map((e) => e.getBoundingClientRect().width)
  const lainnya = u.querySelector<HTMLElement>('[data-ukur="lainnya"]')?.getBoundingClientRect().width ?? 0
  const jarak = Number.parseFloat(getComputedStyle(u).columnGap) || 0
  muat.value = jumlahMuat(chip, w.clientWidth, lainnya, jarak)
}

function tutup(kembalikanFokus: boolean) {
  if (!buka.value) return
  buka.value = false
  if (kembalikanFokus) void nextTick(() => tombolLainnya.value?.focus())
}

function klikLuar(e: Event) {
  if (buka.value && wadah.value && !wadah.value.contains(e.target as Node)) tutup(false)
}

let pengamat: ResizeObserver | undefined
function amati() {
  pengamat?.disconnect()
  if (typeof ResizeObserver === 'undefined') return
  pengamat ??= new ResizeObserver(() => hitung())
  if (wadah.value) pengamat.observe(wadah.value)
  if (ukur.value) pengamat.observe(ukur.value)
}

onMounted(() => {
  hitung()
  amati()
  document.addEventListener('pointerdown', klikLuar)
})
onBeforeUnmount(() => {
  pengamat?.disconnect()
  document.removeEventListener('pointerdown', klikLuar)
})
// Isi berubah (butir datang/pergi, angka berubah): ukur ulang setelah DOM diperbarui. Wadah bisa baru muncul.
watch(() => props.butir.map((b) => b.ringkas).join('|'), async () => {
  await nextTick()
  amati()
  hitung()
})
watch(sisa, (n) => { if (!n) buka.value = false })
// Pindah halaman menutup daftar lengkap. Tanpa router (komponen dipakai di luar aplikasi): tidak ada yang diamati.
const rute = inject(routeLocationKey, null)
watch(() => rute?.fullPath, () => { buka.value = false })
</script>

<template>
  <div v-if="butir.length" ref="wadah" class="jalur-notifikasi" @keydown.esc="tutup(true)">
    <div class="eskalasi" role="alert">
      <template v-for="(b, i) in butir" :key="b.kunci">
        <RouterLink v-if="b.ke" :to="b.ke" class="chip" :class="b.nada" :data-isi="b.isi" :data-kunci="b.kunci" :title="b.kalimat"
          :hidden="i >= terlihat">
          <component :is="b.ikon" v-if="b.ikon" :size="15" aria-hidden="true" />
          <span class="ringkas">{{ b.ringkas }}</span><span class="sr">: {{ b.kalimat }}</span>
        </RouterLink>
        <button v-else-if="b.aksi" type="button" class="chip" :class="b.nada" :data-isi="b.isi" :data-kunci="b.kunci"
          :title="b.kalimat" :hidden="i >= terlihat" @click="b.aksi()">
          <component :is="b.ikon" v-if="b.ikon" :size="15" aria-hidden="true" />
          <span class="ringkas">{{ b.ringkas }}</span><span class="sr">: {{ b.kalimat }}</span>
        </button>
        <span v-else class="chip" :class="b.nada" :data-isi="b.isi" :data-kunci="b.kunci" :title="b.kalimat" :hidden="i >= terlihat">
          <component :is="b.ikon" v-if="b.ikon" :size="15" aria-hidden="true" />
          <span class="ringkas">{{ b.ringkas }}</span><span class="sr">: {{ b.kalimat }}</span>
        </span>
      </template>
      <button v-if="sisa" ref="tombolLainnya" type="button" class="lainnya" :aria-expanded="buka" aria-controls="daftar-notifikasi"
        @click="buka = !buka">
        {{ terlihat ? `+${sisa} lainnya` : `${sisa} peringatan` }}
      </button>
    </div>

    <div class="wadah-ukur" aria-hidden="true">
      <div ref="ukur" class="ukur">
        <span v-for="b in butir" :key="b.kunci" class="chip" :class="b.nada" data-ukur="chip">
          <component :is="b.ikon" v-if="b.ikon" :size="15" />
          <span class="ringkas">{{ b.ringkas }}</span>
        </span>
        <span class="lainnya" data-ukur="lainnya">+9 lainnya</span>
      </div>
    </div>

    <ul v-if="buka && sisa" id="daftar-notifikasi" class="daftar-lengkap">
      <li v-for="b in butir" :key="b.kunci" :class="b.nada">
        <RouterLink v-if="b.ke" :to="b.ke" @click="buka = false">{{ b.kalimat }}</RouterLink>
        <button v-else-if="b.aksi" type="button" @click="buka = false; b.aksi()">{{ b.kalimat }}</button>
        <span v-else>{{ b.kalimat }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.jalur-notifikasi { position: relative; margin: -0.5rem 0 1rem; min-width: 0; }
.eskalasi, .ukur { display: flex; flex-wrap: nowrap; align-items: center; gap: 0.5rem; }
/* Satu baris, tidak pernah melebar: yang tidak muat sudah disembunyikan; padding 4px memberi ruang garis fokus. */
.eskalasi { overflow: hidden; padding: 4px; margin: -4px; }
/* Salinan pengukur: selebar isinya, tidak terlihat, tidak bisa diklik, dan terpotong wadahnya supaya tidak ikut
   melebarkan halaman (pelajaran T-03). */
.wadah-ukur { position: absolute; inset: 0; overflow: hidden; visibility: hidden; pointer-events: none; }
.ukur { position: absolute; top: 0; left: 0; width: max-content; }

.chip, .lainnya {
  position: relative; flex: none; display: inline-flex; align-items: center; gap: 0.35rem; min-height: 32px; padding: 0.25rem 0.65rem;
  border: 0; border-left: 4px solid; border-radius: 4px; font: inherit; font-size: 0.88rem; font-weight: 700; line-height: 1.2;
  white-space: nowrap; text-decoration: none;
}
.chip[hidden] { display: none; }
button.chip, .lainnya { cursor: pointer; }
.chip.kritis { background: var(--critical-bg); color: var(--critical); border-color: var(--critical); }
.chip.waspada { background: var(--warning-bg); color: var(--warning-ink); border-color: var(--warning); }
.lainnya { background: var(--surface); color: var(--ink); border: 1px solid var(--rule); }
.lainnya:hover, .lainnya[aria-expanded='true'] { border-color: var(--ink-3); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

.daftar-lengkap {
  position: absolute; top: calc(100% + 0.3rem); left: 0; z-index: 30; margin: 0; padding: 0.35rem; list-style: none;
  min-width: min(30rem, 100%); max-width: 100%; background: var(--surface); border: 1px solid var(--rule); border-radius: 6px;
  box-shadow: 0 6px 18px rgba(29, 43, 42, 0.16); display: flex; flex-direction: column; gap: 0.25rem;
}
.daftar-lengkap li { border-left: 4px solid; border-radius: 4px; }
.daftar-lengkap li.kritis { background: var(--critical-bg); border-color: var(--critical); color: var(--critical); }
.daftar-lengkap li.waspada { background: var(--warning-bg); border-color: var(--warning); color: var(--warning-ink); }
.daftar-lengkap :is(a, button, span) {
  display: block; width: 100%; padding: 0.4rem 0.65rem; color: inherit; font: inherit; font-weight: 700; text-align: left;
  background: none; border: 0; text-decoration: none;
}
.daftar-lengkap :is(a, button) { cursor: pointer; }
.daftar-lengkap :is(a, button):hover { text-decoration: underline; }

@media print { .jalur-notifikasi { display: none !important; } }
</style>
