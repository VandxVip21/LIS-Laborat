<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue'
import { NButton, NDataTable, NForm, NInput, NModal, NTabPane, NTabs, useMessage, type DataTableColumns } from 'naive-ui'
import { get, post, put } from '@/api/client'
import type { Entitas, Opsi } from './entitas'
import FormField from './FormField.vue'
import PemeriksaanForm from './PemeriksaanForm.vue'
import AlatForm from './AlatForm.vue'

type Baris = Record<string, unknown> & { id: number }
const props = defineProps<{ entitas: Entitas }>()
const pesan = useMessage()
const data = ref<Baris[]>([])
const cari = ref('')
const memuat = ref(false)
const terbuka = ref(false)
const form = ref<Record<string, unknown>>({})
const galat = ref('')
const menyimpan = ref(false)
const opsi = ref<Record<string, Opsi[]>>({})

async function muat() {
  memuat.value = true
  try {
    data.value = await get<Baris[]>(`${props.entitas.url}${cari.value ? `?q=${encodeURIComponent(cari.value)}` : ''}`)
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    memuat.value = false
  }
}

async function muatOpsi() {
  for (const f of props.entitas.field) {
    if (!f.opsiDari) continue
    const rows = await get<Record<string, unknown>[]>(f.opsiDari.url)
    opsi.value[f.key] = rows.map((r) => ({ label: f.opsiDari!.label(r), value: f.opsiDari!.nilai ? f.opsiDari!.nilai(r) : (r.id as number) }))
  }
}

let tunda: ReturnType<typeof setTimeout>
watch(cari, () => { clearTimeout(tunda); tunda = setTimeout(muat, 300) })
watch(() => props.entitas.nama, () => { cari.value = ''; muat(); muatOpsi() })
onMounted(() => { muat(); muatOpsi() })

const kolom = computed<DataTableColumns<Baris>>(() => [
  ...props.entitas.kolom.map((k) => ({
    key: k.key, title: k.label, width: k.lebar, ellipsis: { tooltip: true },
    render: (r: Baris) => (k.format ? k.format(r[k.key], r) : String(r[k.key] ?? '')),
  })),
  { key: 'aksi', title: '', width: 80, render: (r: Baris) => h(NButton, { size: 'small', quaternary: true, onClick: () => buka(r) }, () => 'Ubah') },
])

function buka(r?: Baris) {
  galat.value = ''
  form.value = r ? { ...r } : { ...props.entitas.bawaan }
  terbuka.value = true
}

const fieldTampil = computed(() => props.entitas.field.filter((f) => !f.tampilJika || f.tampilJika(form.value)))

async function simpan() {
  galat.value = ''
  menyimpan.value = true
  const isi = Object.fromEntries(props.entitas.field.map((f) => [f.key, form.value[f.key] === '' ? null : form.value[f.key] ?? null]))
  try {
    const id = form.value.id as number | undefined
    const hasil = id ? await put<Baris>(`${props.entitas.url}/${id}`, isi) : await post<Baris>(props.entitas.url, isi)
    pesan.success(id ? 'Perubahan disimpan.' : `${props.entitas.label} ditambahkan.`)
    form.value = { ...hasil }
    await muat()
    if (!props.entitas.detail || id) terbuka.value = false
  } catch (e) {
    galat.value = (e as Error).message
  } finally {
    menyimpan.value = false
  }
}
</script>

<template>
  <div>
    <div class="alat">
      <NInput v-model:value="cari" placeholder="Cari kode atau nama" clearable class="cari" />
      <NButton type="primary" @click="buka()">Tambah {{ entitas.label.toLowerCase() }}</NButton>
    </div>
    <NDataTable :columns="kolom" :data="data" :loading="memuat" :row-key="(r: Baris) => r.id" size="small"
      :max-height="560" :pagination="{ pageSize: 50 }" />

    <NModal v-model:show="terbuka" preset="card" :title="form.id ? `Ubah ${entitas.label.toLowerCase()}` : `Tambah ${entitas.label.toLowerCase()}`"
      style="width: min(1000px, 96vw)" :mask-closable="false">
      <NTabs type="line" animated>
        <NTabPane name="data" tab="Data">
          <NForm label-placement="left" label-width="200" @submit.prevent="simpan">
            <FormField v-for="f in fieldTampil" :key="f.key" v-model="form[f.key]" :field="f" :opsi="opsi[f.key]" />
            <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
            <div class="tombol">
              <NButton @click="terbuka = false">Tutup</NButton>
              <NButton type="primary" attr-type="submit" :loading="menyimpan">Simpan</NButton>
            </div>
          </NForm>
        </NTabPane>
        <template v-if="entitas.detail === 'pemeriksaan' && form.id">
          <NTabPane v-if="form.is_panel" name="panel" tab="Anggota panel">
            <PemeriksaanForm :id="form.id as number" bagian="panel" @berubah="muat" />
          </NTabPane>
          <NTabPane v-if="!form.is_panel" name="rujukan" tab="Nilai rujukan">
            <PemeriksaanForm :id="form.id as number" bagian="rujukan" />
          </NTabPane>
        </template>
        <NTabPane v-if="entitas.detail === 'alat' && form.id" name="mapping" tab="Mapping kode">
          <AlatForm :id="form.id as number" />
        </NTabPane>
      </NTabs>
      <p v-if="entitas.detail && !form.id" class="redup catatan">
        Simpan dulu, lalu {{ entitas.detail === 'alat' ? 'atur mapping kode alat' : 'atur nilai rujukan atau anggota panel' }}.
      </p>
    </NModal>
  </div>
</template>

<style scoped>
.alat { display: flex; gap: 0.75rem; margin-bottom: 0.9rem; }
.cari { max-width: 320px; }
.galat { color: var(--critical); margin: 0.2rem 0 0.8rem; }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; }
.catatan { margin: 0.5rem 0 0; }
</style>
