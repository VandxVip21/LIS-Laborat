<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useRouter } from 'vue-router'
import { useSesi } from '@/stores/sesi'
import { HALAMAN } from './halaman'

const props = defineProps<{ halaman?: string }>()
const sesi = useSesi()
const router = useRouter()

const KOMPONEN = {
  ringkasan: defineAsyncComponent(() => import('./RingkasanInv.vue')),
  stok: defineAsyncComponent(() => import('./StokInv.vue')),
  'buka-vial': defineAsyncComponent(() => import('./BukaVialInv.vue')),
  pemakaian: defineAsyncComponent(() => import('./PemakaianInv.vue')),
  suhu: defineAsyncComponent(() => import('./SuhuInv.vue')),
  permintaan: defineAsyncComponent(() => import('./PermintaanInv.vue')),
  penerimaan: defineAsyncComponent(() => import('./PenerimaanInv.vue')),
  opname: defineAsyncComponent(() => import('./OpnameInv.vue')),
  pemusnahan: defineAsyncComponent(() => import('./PemusnahanInv.vue')),
  laporan: defineAsyncComponent(() => import('./LaporanInv.vue')),
  master: defineAsyncComponent(() => import('./MasterInv.vue')),
} as const

const boleh = computed(() => HALAMAN.filter((h) => sesi.punyaPeran(...h.peran)))
const aktif = computed(() => boleh.value.find((h) => h.nama === props.halaman) ?? boleh.value[0])
const komponen = computed(() => (aktif.value ? KOMPONEN[aktif.value.nama as keyof typeof KOMPONEN] : null))
</script>

<template>
  <div class="inv">
    <header class="kepala-halaman">
      <h1>Inventory lab</h1>
      <p>Reagen, kontrol, BMHP, dan rapid test: stok per lot dan ED, pemakaian otomatis dari hasil, suhu penyimpanan.</p>
    </header>
    <nav class="inv-tab" aria-label="Bagian inventory">
      <button v-for="h in boleh" :key="h.nama" type="button" :class="{ aktif: h.nama === aktif?.nama }"
        :aria-current="h.nama === aktif?.nama ? 'page' : undefined"
        @click="router.replace({ name: 'inventory', params: { halaman: h.nama } })">
        <component :is="h.ikon" :size="16" aria-hidden="true" />{{ h.label }}
      </button>
    </nav>
    <section class="panel inv-isi">
      <component :is="komponen" v-if="komponen" @buka="(n: string) => router.replace({ name: 'inventory', params: { halaman: n } })" />
    </section>
  </div>
</template>

<style scoped>
.inv-tab { display: flex; gap: 0.2rem; flex-wrap: wrap; }
.inv-tab button {
  display: flex; align-items: center; gap: 0.4rem; font: inherit; background: none; border: 1px solid transparent; border-bottom: 0;
  padding: 0.45rem 0.8rem; border-radius: 6px 6px 0 0; cursor: pointer; color: var(--ink-2);
}
.inv-tab button:hover { color: var(--ink); background: var(--rule-2); }
.inv-tab button.aktif { background: var(--surface); border-color: var(--rule); color: var(--ink); font-weight: 700; position: relative; top: 1px; }
.inv-isi { padding: 1.1rem 1.2rem 1.4rem; border-top-left-radius: 0; }
</style>

<style>
/* Gaya bersama halaman inventory (komponen anak dirender di dalam .inv). */
.inv h2 { font-size: 1.05rem; margin: 0 0 0.6rem; }
.inv .baris-alat { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; margin-bottom: 0.9rem; }
.inv .baris-alat .dorong { margin-left: auto; }
.inv .tabel { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.94rem; }
.inv .tabel th { text-align: left; padding: 0.45rem 0.6rem; border-bottom: 1px solid var(--rule); background: var(--page); font-weight: 700; white-space: nowrap; }
.inv .tabel td { padding: 0.45rem 0.6rem; border-bottom: 1px solid var(--rule-2); vertical-align: top; }
.inv .tabel td.angka, .inv .tabel th.angka { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.inv .tabel tr.redup td { color: var(--ink-3); }
.inv .tabel tbody tr:hover td { background: #fafcfb; }
.inv .kosong { color: var(--ink-3); padding: 0.8rem 0; margin: 0; }
.inv .galat { color: var(--critical); margin: 0.4rem 0; }
.inv .status { display: inline-block; padding: 0 0.45rem; border-radius: 3px; font-size: 0.84rem; font-weight: 700; white-space: nowrap; }
.inv .status.baik { background: var(--good-bg); color: var(--good); }
.inv .status.waspada { background: var(--warning-bg); color: var(--warning-ink); }
.inv .status.kritis { background: var(--critical-bg); color: var(--critical); }
.inv .status.netral { background: var(--rule-2); color: var(--ink-2); }
.inv .status.info { background: var(--steel-bg); color: var(--steel); }
.inv .bantuan { color: var(--ink-3); font-size: 0.86rem; margin: 0.2rem 0 0; }
.inv .kisi-form { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.8rem 1rem; align-items: end; }
.inv .kisi-form label > span { display: block; font-weight: 700; font-size: 0.88rem; margin-bottom: 0.25rem; }
.inv .tombol-kanan { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem; }
.inv .bagian { margin-top: 1.6rem; padding-top: 1.2rem; border-top: 1px solid var(--rule-2); }
.inv .bagian:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
</style>
