<script setup lang="ts">
import { ref } from 'vue'
import { NButton } from 'naive-ui'
import { Volume2, VolumeX } from 'lucide-vue-next'
import { useAlarmSound } from '@/hooks/useAlarmSound'

/**
 * Browser memblokir suara sampai pengguna menekan sesuatu. Setelah login analis melihat banner ini.
 * Bila ditunda ("Nanti"), banner hilang dan pengingatnya menjadi chip di jalur notifikasi global (AlarmProvider,
 * audit tata letak T-01), supaya tidak menambah baris banner sendiri.
 */
const ditunda = defineModel<boolean>('ditunda', { default: false })
const { aktif, didukung, aktifkan } = useAlarmSound()
const ditolak = ref(false)

async function klik() {
  ditolak.value = !(await aktifkan())
}
</script>

<template>
  <template v-if="!aktif">
    <section v-if="!ditunda" class="banner" aria-labelledby="judul-suara">
      <VolumeX class="ikon" :size="22" aria-hidden="true" />
      <div class="teks">
        <h2 id="judul-suara">Aktifkan suara alarm nilai kritis</h2>
        <p v-if="!didukung">Browser ini tidak bisa memutar suara alarm. Pakai Chrome, Edge, atau Firefox versi terbaru di PC lab.</p>
        <p v-else>Browser baru mengizinkan suara setelah Anda menekan tombol ini. Tanpa suara, nilai kritis baru hanya tampil di layar.</p>
        <p v-if="ditolak" class="ditolak" role="alert">Browser masih menolak suara. Periksa ikon pengeras suara di bilah alamat, lalu coba lagi.</p>
      </div>
      <div class="aksi">
        <NButton v-if="didukung" type="primary" @click="klik">
          <template #icon><Volume2 :size="18" aria-hidden="true" /></template>
          Aktifkan suara
        </NButton>
        <NButton quaternary @click="ditunda = true">Nanti</NButton>
      </div>
    </section>
  </template>
</template>

<style scoped>
.banner {
  display: flex; align-items: center; gap: 0.9rem; padding: 0.8rem 1rem; margin-bottom: 1rem;
  background: var(--warning-bg); border: 1px solid #f1d38a; border-left: 4px solid var(--warning); border-radius: 4px;
}
.ikon { flex: none; color: var(--warning-ink); }
.teks { flex: 1; min-width: 0; }
.teks h2 { font-size: 1rem; }
.teks p { margin: 0.15rem 0 0; color: var(--ink-2); font-size: 0.9rem; }
.ditolak { color: var(--critical) !important; font-weight: 700; }
.aksi { display: flex; gap: 0.4rem; flex: none; }
</style>
