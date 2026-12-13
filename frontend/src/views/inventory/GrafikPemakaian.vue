<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { rupiah } from '@/lib/format'

/** Nilai rupiah per bulan: dipakai (semua PAKAI_*) dan terbuang (rusak + kedaluwarsa). Batang bertumpuk, satu sumbu. */
const props = defineProps<{ data: { bulan: string; dipakai: number | string; terbuang: number | string }[] }>()

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const namaBulan = (b: string) => { const [t, m] = b.split('-'); return `${BULAN[Number(m) - 1]} ${t!.slice(2)}` }
const baris = computed(() => props.data.map((d) => ({ ...d, label: namaBulan(d.bulan), p: Number(d.dipakai), t: Number(d.terbuang) })))

// Lebar mengikuti wadah agar teks sumbu tetap 11px (tidak ikut diskalakan seperti viewBox).
const wadah = ref<HTMLElement | null>(null)
const lebar = ref(640)
let amati: ResizeObserver | undefined
onMounted(() => {
  amati = new ResizeObserver(([e]) => { lebar.value = Math.max(320, Math.floor(e!.contentRect.width)) })
  if (wadah.value) amati.observe(wadah.value)
})
onBeforeUnmount(() => amati?.disconnect())
const T = 220, KIRI = 64, BAWAH = 26, ATAS = 8
const tinggi = T - BAWAH - ATAS
const maks = computed(() => {
  const m = Math.max(1, ...baris.value.map((b) => b.p + b.t))
  const pangkat = 10 ** Math.floor(Math.log10(m))
  return Math.ceil(m / pangkat) * pangkat
})
const L = computed(() => lebar.value)
const garis = computed(() => [0, 0.5, 1].map((f) => ({ y: ATAS + tinggi * (1 - f), nilai: maks.value * f })))
const singkat = (n: number) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`
  : n >= 1e3 ? `${(n / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 0 })} rb` : String(Math.round(n)))
const lebarKolom = computed(() => (L.value - KIRI - 8) / Math.max(1, baris.value.length))
const lebarBatang = computed(() => Math.min(44, lebarKolom.value * 0.55))
const skala = (n: number) => (n / maks.value) * tinggi
const JEDA = 2 // celah 2px warna permukaan antar segmen

const batang = computed(() => baris.value.map((b, i) => {
  const x = KIRI + lebarKolom.value * i + (lebarKolom.value - lebarBatang.value) / 2
  const hp = skala(b.p), ht = skala(b.t)
  const yp = ATAS + tinggi - hp
  const yt = yp - (ht > 0 && hp > 0 ? JEDA : 0) - ht
  return { ...b, x, hp, ht, yp, yt, tengah: x + lebarBatang.value / 2 }
}))

/** Segmen paling atas saja yang ujungnya dibulatkan 4px; dasar tetap rata di garis nol. */
function jalur(x: number, y: number, w: number, h: number, bulat: boolean) {
  if (h <= 0) return ''
  const r = bulat ? Math.min(4, h, w / 2) : 0
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}

const sorot = ref<number | null>(null)
const tabel = ref(false)
const total = computed(() => baris.value.reduce((a, b) => ({ p: a.p + b.p, t: a.t + b.t }), { p: 0, t: 0 }))
const kosong = computed(() => total.value.p + total.value.t === 0)
</script>

<template>
  <figure ref="wadah" class="grafik">
    <figcaption>
      <div>
        <strong>Nilai pemakaian 6 bulan</strong>
        <span class="redup">Total dipakai {{ rupiah(total.p) }}, terbuang {{ rupiah(total.t) }}</span>
      </div>
      <div class="kanan">
        <span class="legenda"><i class="seri-1" />Dipakai</span>
        <span class="legenda"><i class="seri-2" />Terbuang (rusak, kedaluwarsa)</span>
        <button type="button" class="ganti" :aria-pressed="tabel" @click="tabel = !tabel">{{ tabel ? 'Lihat grafik' : 'Lihat tabel' }}</button>
      </div>
    </figcaption>

    <table v-if="tabel" class="tabel">
      <thead><tr><th>Bulan</th><th class="angka">Dipakai</th><th class="angka">Terbuang</th></tr></thead>
      <tbody><tr v-for="b in baris" :key="b.bulan"><td>{{ b.label }}</td><td class="angka">{{ rupiah(b.p) }}</td><td class="angka">{{ rupiah(b.t) }}</td></tr></tbody>
    </table>

    <p v-else-if="kosong" class="kosong">Belum ada pemakaian bernilai rupiah dalam 6 bulan terakhir. Grafik terisi setelah ada pemakaian dari batch yang punya harga.</p>
    <div v-else class="kanvas" @mouseleave="sorot = null">
      <svg :width="L" :height="T" role="img" :aria-label="`Nilai pemakaian per bulan, total dipakai ${rupiah(total.p)} dan terbuang ${rupiah(total.t)}`">
        <g class="sumbu">
          <g v-for="g in garis" :key="g.nilai">
            <line :x1="KIRI" :x2="L - 4" :y1="g.y" :y2="g.y" :class="{ nol: g.nilai === 0 }" />
            <text :x="KIRI - 8" :y="g.y + 4" text-anchor="end">{{ singkat(g.nilai) }}</text>
          </g>
          <text v-for="b in batang" :key="b.bulan" :x="b.tengah" :y="T - 8" text-anchor="middle">{{ b.label }}</text>
        </g>
        <g v-for="(b, i) in batang" :key="b.bulan" :class="{ redam: sorot !== null && sorot !== i }">
          <rect :x="b.x - (lebarKolom - lebarBatang) / 2" :y="ATAS" :width="lebarKolom" :height="tinggi" fill="transparent"
            @mouseenter="sorot = i" />
          <path class="seri-1" :d="jalur(b.x, b.yp, lebarBatang, b.hp, b.ht <= 0)" pointer-events="none" />
          <path class="seri-2" :d="jalur(b.x, b.yt, lebarBatang, b.ht, true)" pointer-events="none" />
        </g>
      </svg>
      <div v-if="sorot !== null" class="tooltip" role="status"
        :style="{ left: `${batang[sorot]!.tengah}px` }">
        <strong>{{ batang[sorot]!.label }}</strong>
        <span><i class="seri-1" />Dipakai <b>{{ rupiah(batang[sorot]!.p) }}</b></span>
        <span><i class="seri-2" />Terbuang <b>{{ rupiah(batang[sorot]!.t) }}</b></span>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.grafik { margin: 0; --seri-1: #257de0; --seri-2: #f47230; }
figcaption { display: flex; justify-content: space-between; gap: 1rem; flex-wrap: wrap; margin-bottom: 0.5rem; }
figcaption > div:first-child { display: flex; flex-direction: column; }
.kanan { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; font-size: 0.88rem; color: var(--ink-2); }
.legenda { display: inline-flex; align-items: center; gap: 0.35rem; }
i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; }
i.seri-1 { background: var(--seri-1); }
i.seri-2 { background: var(--seri-2); }
.ganti { font: inherit; font-size: 0.86rem; background: none; border: 1px solid var(--rule); border-radius: 4px; padding: 0.2rem 0.6rem; cursor: pointer; color: var(--steel); }
.kanvas { position: relative; }
svg { display: block; }
.sumbu text { font-size: 11px; fill: var(--ink-3); }
.sumbu line { stroke: var(--rule-2); stroke-width: 1; }
.sumbu line.nol { stroke: var(--rule); }
path.seri-1 { fill: var(--seri-1); }
path.seri-2 { fill: var(--seri-2); }
g.redam path { opacity: 0.35; }
.tooltip {
  position: absolute; top: 0; transform: translateX(-50%); pointer-events: none; background: var(--surface);
  border: 1px solid var(--rule); border-radius: 4px; padding: 0.4rem 0.6rem; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  display: flex; flex-direction: column; gap: 0.1rem; font-size: 0.86rem; white-space: nowrap; color: var(--ink);
}
.tooltip span { display: flex; align-items: center; gap: 0.35rem; }
.tooltip b { margin-left: auto; padding-left: 0.6rem; font-variant-numeric: tabular-nums; }
</style>
