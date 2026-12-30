<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ENTITAS } from './entitas'
import MasterTabel from './MasterTabel.vue'

const props = defineProps<{ entitas?: string }>()
const router = useRouter()
const aktif = computed(() => ENTITAS.find((e) => e.nama === props.entitas) ?? ENTITAS[0])
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Master data</h1>
      <p>Data acuan yang dipakai registrasi, input hasil, dan interfacing alat.</p>
    </header>
    <nav class="tab" aria-label="Jenis master data">
      <button v-for="e in ENTITAS" :key="e.nama" type="button" :class="{ aktif: e.nama === aktif.nama }"
        @click="router.replace({ name: 'master', params: { entitas: e.nama } })">{{ e.label }}</button>
    </nav>
    <section class="panel isi-tab">
      <MasterTabel :entitas="aktif" />
    </section>
  </div>
</template>

<style scoped>
.tab { display: flex; gap: 0.25rem; flex-wrap: wrap; }
.tab button { font: inherit; background: none; border: 1px solid transparent; border-bottom: 0; padding: 0.45rem 0.9rem;
  border-radius: 6px 6px 0 0; cursor: pointer; color: var(--ink-2); }
.tab button.aktif { background: var(--surface); border-color: var(--rule); color: var(--ink); font-weight: 700; position: relative; top: 1px; }
.isi-tab { padding: 1rem; border-top-left-radius: 0; }
/* T-12: di layar sempit tab dirapatkan supaya ketujuh jenis master tetap satu baris. */
@media (max-width: 1100px) { .tab { gap: 0.1rem; } .tab button { padding: 0.45rem 0.6rem; } }
</style>
