<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSesi } from '@/stores/sesi'
import { get } from '@/api/client'
import type { Peringatan } from '@/api/tipe'
import { MENU, MENU_ADMIN } from '@/router/menu'

const sesi = useSesi()
const router = useRouter()
const peran = computed(() => sesi.pengguna?.peran)
const menu = computed(() => MENU.filter((m) => peran.value && m.peran.includes(peran.value)))
// Eskalasi (temuan audit T9, T8): tampil di semua halaman untuk peran lab, diperbarui tiap menit.
const peringatan = ref<Peringatan | null>(null)
const lab = computed(() => ['ADMIN', 'ANALIS', 'DOKTER_PK'].includes(peran.value ?? ''))
let jedaPeringatan: ReturnType<typeof setInterval> | undefined
async function muatPeringatan() {
  if (!lab.value) return
  try { peringatan.value = await get<Peringatan>('/hasil/peringatan', { latar: true }) } catch { /* banner tidak wajib */ }
}
// Sesi bisa selesai dimuat setelah layout terpasang; muat begitu peran diketahui dan tiap pindah halaman.
const rute = useRoute()
watch([lab, () => rute.fullPath], ([v]) => { if (v) muatPeringatan() }, { immediate: true })
onMounted(() => { jedaPeringatan = setInterval(muatPeringatan, 60_000) })
onBeforeUnmount(() => clearInterval(jedaPeringatan))
const menuAdmin = computed(() => MENU_ADMIN.filter((m) => peran.value && m.peran.includes(peran.value)))

const NAMA_PERAN: Record<string, string> = {
  ADMIN: 'Administrator', SAMPLING: 'Petugas sampling', ANALIS: 'Analis', DOKTER_PK: 'Dokter Sp.PK', KASIR: 'Kasir',
}

async function keluar() {
  await sesi.keluar()
  router.push({ name: 'masuk' })
}
</script>

<template>
  <div class="kerangka">
    <aside class="samping">
      <RouterLink to="/" class="merek">LIS</RouterLink>
      <nav aria-label="Menu utama">
        <RouterLink v-for="m in menu" :key="m.nama" :to="{ name: m.nama }" class="tautan">
          <span class="label">{{ m.label }}</span>
          <span class="ket">{{ m.keterangan }}</span>
        </RouterLink>
        <template v-if="menuAdmin.length">
          <hr />
          <RouterLink v-for="m in menuAdmin" :key="m.nama" :to="{ name: m.nama }" class="tautan">
            <span class="label">{{ m.label }}</span>
            <span class="ket">{{ m.keterangan }}</span>
          </RouterLink>
        </template>
      </nav>
      <div class="akun">
        <strong>{{ sesi.pengguna?.nama }}</strong>
        <span>{{ NAMA_PERAN[peran ?? ''] }}</span>
        <button type="button" class="keluar" @click="keluar">Keluar</button>
      </div>
    </aside>
    <main class="isi">
      <div v-if="peringatan && (peringatan.kritis_terlambat || peringatan.revisi_belum_disampaikan || peringatan.layanan_alat_mati || peringatan.pesan_alat_perlu_tindakan)" class="eskalasi" role="alert">
        <RouterLink v-if="peringatan.kritis_terlambat" :to="{ name: 'hasil', query: { tahap: 'isi' } }" class="butir kritis">
          {{ peringatan.kritis_terlambat }} nilai kritis belum dilaporkan lebih dari {{ peringatan.batas_menit }} menit
        </RouterLink>
        <RouterLink v-if="peringatan.revisi_belum_disampaikan" :to="{ name: 'hasil', query: { tahap: 'revisi' } }" class="butir revisi">
          {{ peringatan.revisi_belum_disampaikan }} koreksi hasil belum disampaikan ke pengirim
        </RouterLink>
        <RouterLink v-if="peringatan.layanan_alat_mati" :to="{ name: 'alat' }" class="butir kritis">
          Layanan alat tidak berjalan: hasil dari analyzer tidak masuk ke LIS
        </RouterLink>
        <RouterLink v-if="peringatan.pesan_alat_perlu_tindakan" :to="{ name: 'alat' }" class="butir revisi">
          {{ peringatan.pesan_alat_perlu_tindakan }} pesan dari alat perlu ditindaklanjuti
        </RouterLink>
      </div>
      <slot />
    </main>
  </div>
</template>

<style scoped>
.kerangka { display: grid; grid-template-columns: 216px 1fr; min-height: 100vh; }
.samping {
  background: var(--ink); color: #dfe7e5; display: flex; flex-direction: column; padding: 1.1rem 0.75rem;
  position: sticky; top: 0; height: 100vh;
}
.merek { color: #fff; font-weight: 900; font-size: 1.6rem; letter-spacing: 0.04em; text-decoration: none; padding: 0 0.6rem 1rem; }
nav { display: flex; flex-direction: column; gap: 2px; flex: 1; overflow-y: auto; }
.tautan { display: flex; flex-direction: column; padding: 0.5rem 0.6rem; border-radius: 4px; color: inherit; text-decoration: none;
  border-left: 3px solid transparent; }
.tautan:hover { background: rgba(255, 255, 255, 0.06); }
.tautan.router-link-active { background: rgba(255, 255, 255, 0.1); border-left-color: #7fb3d8; color: #fff; }
.label { font-weight: 700; }
.ket { font-size: 0.78rem; color: #9fb0ad; }
hr { border: 0; border-top: 1px solid rgba(255, 255, 255, 0.12); margin: 0.6rem 0.4rem; }
.akun { display: flex; flex-direction: column; gap: 0.1rem; padding: 0.8rem 0.6rem 0; border-top: 1px solid rgba(255, 255, 255, 0.12); font-size: 0.86rem; }
.akun span { color: #9fb0ad; }
.keluar { margin-top: 0.5rem; align-self: flex-start; background: none; border: 1px solid rgba(255, 255, 255, 0.25);
  color: #dfe7e5; border-radius: 4px; padding: 0.25rem 0.7rem; font: inherit; cursor: pointer; }
.keluar:hover { border-color: #fff; color: #fff; }
.isi { padding: 1.5rem 2rem 3rem; min-width: 0; }
.eskalasi { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: -0.5rem 0 1rem; }
.butir { padding: 0.45rem 0.8rem; border-radius: 4px; font-weight: 700; text-decoration: none; border-left: 4px solid; }
.butir.kritis { background: #fdecec; color: var(--critical); border-color: var(--critical); }
.butir.revisi { background: var(--warning-bg); color: var(--warning-ink); border-color: var(--warning); }
@media (max-width: 860px) {
  .kerangka { grid-template-columns: 1fr; }
  .samping { position: static; height: auto; }
  nav { flex-direction: row; flex-wrap: wrap; }
  .ket { display: none; }
  .isi { padding: 1rem; }
}
</style>
