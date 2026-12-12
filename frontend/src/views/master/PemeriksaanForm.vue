<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { NButton, NInput, NInputNumber, NSelect, useMessage } from 'naive-ui'
import { get, put } from '@/api/client'
import type { Pemeriksaan } from '@/api/tipe'

const props = defineProps<{ id: number; bagian: 'panel' | 'rujukan' }>()
const emit = defineEmits<{ berubah: [] }>()
const pesan = useMessage()
const galat = ref('')

interface Rujukan {
  jk: 'L' | 'P' | 'S'; umur_min_hari: number; umur_max_hari: number
  nilai_min: string | null; nilai_max: string | null; kritis_min: string | null; kritis_max: string | null; teks_rujukan: string | null
}
const rujukan = ref<Rujukan[]>([])
const anggota = ref<{ test_id: number | null; urutan: number }[]>([])
const opsiTes = ref<{ label: string; value: number }[]>([])
const JK = [{ label: 'Semua', value: 'S' }, { label: 'Laki-laki', value: 'L' }, { label: 'Perempuan', value: 'P' }]

onMounted(async () => {
  if (props.bagian === 'rujukan') {
    rujukan.value = rapikan(await get<Rujukan[]>(`/master/pemeriksaan/${props.id}/rujukan`))
  } else {
    const semua = await get<Pemeriksaan[]>('/master/pemeriksaan')
    opsiTes.value = semua.filter((t) => !t.is_panel && t.id !== props.id).map((t) => ({ label: `${t.kode} – ${t.nama}`, value: t.id }))
    anggota.value = (semua.find((t) => t.id === props.id)?.anggota ?? []).map((a) => ({ test_id: a.test_id, urutan: a.urutan }))
  }
})

/** "13.0000" -> "13", "12.5000" -> "12.5" supaya mudah dibaca dan diedit. */
function rapikan(rows: Rujukan[]): Rujukan[] {
  const r = (v: string | null) => (v == null ? null : String(Number(v)))
  return rows.map((x) => ({ ...x, nilai_min: r(x.nilai_min), nilai_max: r(x.nilai_max), kritis_min: r(x.kritis_min), kritis_max: r(x.kritis_max) }))
}

function tambah() {
  if (props.bagian === 'rujukan') {
    rujukan.value.push({ jk: 'S', umur_min_hari: 0, umur_max_hari: 54750, nilai_min: null, nilai_max: null, kritis_min: null, kritis_max: null, teks_rujukan: null })
  } else {
    anggota.value.push({ test_id: null, urutan: anggota.value.length + 1 })
  }
}

async function simpan() {
  galat.value = ''
  try {
    if (props.bagian === 'rujukan') {
      const bersih = rujukan.value.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === '' ? null : v])))
      rujukan.value = rapikan(await put<Rujukan[]>(`/master/pemeriksaan/${props.id}/rujukan`, bersih))
    } else {
      await put(`/master/pemeriksaan/${props.id}/panel`, anggota.value.filter((a) => a.test_id))
      emit('berubah')
    }
    pesan.success('Tersimpan.')
  } catch (e) {
    galat.value = (e as Error).message
  }
}
</script>

<template>
  <div>
    <table v-if="bagian === 'rujukan'" class="grid">
      <thead>
        <tr><th>Jenis kelamin</th><th>Umur dari (hari)</th><th>sampai (hari)</th><th>Normal min</th><th>max</th><th>Kritis min</th><th>max</th><th>Teks di cetakan</th><th></th></tr>
      </thead>
      <tbody>
        <tr v-for="(r, i) in rujukan" :key="i">
          <td><NSelect v-model:value="r.jk" :options="JK" size="small" /></td>
          <td><NInputNumber v-model:value="r.umur_min_hari" size="small" :show-button="false" /></td>
          <td><NInputNumber v-model:value="r.umur_max_hari" size="small" :show-button="false" /></td>
          <td><NInput v-model:value="r.nilai_min" size="small" /></td>
          <td><NInput v-model:value="r.nilai_max" size="small" /></td>
          <td><NInput v-model:value="r.kritis_min" size="small" /></td>
          <td><NInput v-model:value="r.kritis_max" size="small" /></td>
          <td><NInput v-model:value="r.teks_rujukan" size="small" placeholder="12.0 - 15.0" /></td>
          <td><NButton size="small" quaternary @click="rujukan.splice(i, 1)">Hapus</NButton></td>
        </tr>
      </tbody>
    </table>
    <table v-else class="grid">
      <thead><tr><th>Urutan</th><th>Parameter</th><th></th></tr></thead>
      <tbody>
        <tr v-for="(a, i) in anggota" :key="i">
          <td style="width: 90px"><NInputNumber v-model:value="a.urutan" size="small" :show-button="false" /></td>
          <td><NSelect v-model:value="a.test_id" :options="opsiTes" filterable size="small" /></td>
          <td style="width: 70px"><NButton size="small" quaternary @click="anggota.splice(i, 1)">Hapus</NButton></td>
        </tr>
      </tbody>
    </table>
    <p class="redup ket" v-if="bagian === 'rujukan'">Umur dalam hari: 1 tahun = 365. Baris dengan jenis kelamin yang cocok didahulukan dari "Semua".</p>
    <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
    <div class="tombol">
      <NButton @click="tambah">Tambah baris</NButton>
      <NButton type="primary" @click="simpan">Simpan {{ bagian === 'rujukan' ? 'nilai rujukan' : 'anggota panel' }}</NButton>
    </div>
  </div>
</template>

<style scoped>
.grid { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
.grid th { text-align: left; font-weight: 700; padding: 0.3rem; color: var(--ink-2); border-bottom: 1px solid var(--rule); }
.grid td { padding: 0.25rem; }
.ket { font-size: 0.85rem; }
.galat { color: var(--critical); }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.8rem; }
</style>
