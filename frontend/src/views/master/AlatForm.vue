<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { NButton, NInput, NSelect, useMessage } from 'naive-ui'
import { get, put } from '@/api/client'
import type { Pemeriksaan } from '@/api/tipe'

const props = defineProps<{ id: number }>()
const pesan = useMessage()
const galat = ref('')
const baris = ref<{ kode_alat: string; test_id: number | null; faktor: string }[]>([])
const opsiTes = ref<{ label: string; value: number }[]>([])
const tanpa = ref<string[] | null>(null)

async function isiDariProfil() {
  galat.value = ''
  try {
    const s = await get<{ mapping: { kode_alat: string; test_id: number; faktor: string }[]; tanpa_pemeriksaan: string[] }>(
      `/alat/${props.id}/saran-mapping`)
    const ada = new Set(baris.value.map((b) => b.kode_alat.trim().toUpperCase()))
    const baru = s.mapping.filter((m) => !ada.has(m.kode_alat.toUpperCase()))
    baris.value.push(...baru.map((m) => ({ kode_alat: m.kode_alat, test_id: m.test_id, faktor: String(m.faktor) })))
    tanpa.value = s.tanpa_pemeriksaan
    pesan.info(baru.length ? `${baru.length} baris ditambahkan dari profil. Periksa lalu simpan.` : 'Semua kode dari profil sudah ada.')
  } catch (e) {
    galat.value = (e as Error).message
  }
}

onMounted(async () => {
  const [m, tes] = await Promise.all([
    get<{ kode_alat: string; test_id: number; faktor: string }[]>(`/master/alat/${props.id}/mapping`),
    get<Pemeriksaan[]>('/master/pemeriksaan'),
  ])
  baris.value = m
  opsiTes.value = tes.filter((t) => !t.is_panel).map((t) => ({ label: `${t.kode} – ${t.nama}`, value: t.id }))
})

async function simpan() {
  galat.value = ''
  try {
    baris.value = await put(`/master/alat/${props.id}/mapping`, baris.value.filter((b) => b.kode_alat && b.test_id))
    pesan.success('Mapping disimpan.')
  } catch (e) {
    galat.value = (e as Error).message
  }
}
</script>

<template>
  <div>
    <p class="redup">Kode parameter yang dikirim alat, dipasangkan ke pemeriksaan di LIS. Faktor dipakai bila satuan alat berbeda
      (mis. alat mengirim g/L, LIS memakai g/dL: faktor 0.1).</p>
    <table class="grid">
      <thead><tr><th>Kode di alat</th><th>Pemeriksaan LIS</th><th>Faktor</th><th></th></tr></thead>
      <tbody>
        <tr v-for="(b, i) in baris" :key="i">
          <td style="width: 140px"><NInput v-model:value="b.kode_alat" size="small" /></td>
          <td><NSelect v-model:value="b.test_id" :options="opsiTes" filterable size="small" /></td>
          <td style="width: 100px"><NInput v-model:value="b.faktor" size="small" /></td>
          <td style="width: 70px"><NButton size="small" quaternary @click="baris.splice(i, 1)">Hapus</NButton></td>
        </tr>
      </tbody>
    </table>
    <p v-if="tanpa?.length" class="redup">Kode profil yang belum punya pemeriksaan di master: <span class="kode">{{ tanpa.join(', ') }}</span>.
      Tambahkan pemeriksaannya di tab Pemeriksaan bila lab Anda melaporkannya.</p>
    <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
    <div class="tombol">
      <NButton @click="isiDariProfil">Isi dari profil alat</NButton>
      <NButton @click="baris.push({ kode_alat: '', test_id: null, faktor: '1' })">Tambah baris</NButton>
      <NButton type="primary" @click="simpan">Simpan mapping</NButton>
    </div>
  </div>
</template>

<style scoped>
.grid { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
.grid th { text-align: left; font-weight: 700; padding: 0.3rem; color: var(--ink-2); border-bottom: 1px solid var(--rule); }
.grid td { padding: 0.25rem; }
.galat { color: var(--critical); }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.8rem; }
</style>
