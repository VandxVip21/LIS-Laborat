<script setup lang="ts">
import { computed, h, onMounted, ref, useId, watch } from 'vue'
import { NButton, NDataTable, NForm, NInput, NModal, NTabPane, NTabs, useMessage, type DataTableColumns } from 'naive-ui'
import { get, post, put } from '@/api/client'
import { LEBAR, lebarGulir } from '@/lib/tabel'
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
/** Tab dialog yang terbuka. Tombol Simpan di kaki dialog hanya untuk tab Data; tab lain punya tombol simpannya sendiri. */
const tabDialog = ref('data')
/** Tombol Simpan ada di kaki dialog, di luar <form>; atribut form menyambungkannya (Enter di isian tetap menyimpan). */
const idForm = useId()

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

// T-05: tanpa elipsis (nama dilipat, tidak dipotong); kolom pendek berlebar tetap, kolom tanpa lebar mengambil sisa.
// Bila tabel lebih lebar dari wadahnya, kolom pertama tetap di kiri dan tombol Ubah tetap di kanan; bayangan di tepi
// kolom tetap menandakan ada kolom lain yang bisa digulir.
const kolom = computed<DataTableColumns<Baris>>(() => [
  ...props.entitas.kolom.map((k, i) => ({
    key: k.key, title: k.label, width: k.lebar, fixed: i === 0 ? ('left' as const) : undefined,
    render: (r: Baris) => (k.format ? k.format(r[k.key], r) : String(r[k.key] ?? '')),
  })),
  { key: 'aksi', title: '', width: LEBAR.aksiUbah, fixed: 'right' as const,
    render: (r: Baris) => h(NButton, { size: 'small', quaternary: true, onClick: () => buka(r) }, () => 'Ubah') },
])
const lebarTabel = computed(() => lebarGulir([...props.entitas.kolom.map((k) => k.lebar), LEBAR.aksiUbah]))

function buka(r?: Baris) {
  galat.value = ''
  form.value = r ? { ...r } : { ...props.entitas.bawaan }
  tabDialog.value = 'data'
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
    <NDataTable class="tabel-data" :columns="kolom" :data="data" :loading="memuat" :row-key="(r: Baris) => r.id" size="small"
      :max-height="560" :scroll-x="lebarTabel" :pagination="{ pageSize: 50 }" />

    <!-- T-04: dialog setinggi layar paling banyak; kepala (judul, tutup) dan kaki (galat, Tutup, Simpan) tetap,
         hanya isinya yang digulir. -->
    <NModal v-model:show="terbuka" preset="card" :title="form.id ? `Ubah ${entitas.label.toLowerCase()}` : `Tambah ${entitas.label.toLowerCase()}`"
      style="width: min(1000px, 96vw); max-height: calc(100vh - 4rem)"
      content-style="overflow-y: auto; min-height: 0" :segmented="{ footer: 'soft' }" :mask-closable="false">
      <NTabs v-model:value="tabDialog" type="line" animated>
        <NTabPane name="data" tab="Data">
          <NForm :id="idForm" label-placement="left" label-width="200" @submit.prevent="simpan">
            <FormField v-for="f in fieldTampil" :key="f.key" v-model="form[f.key]" :field="f" :opsi="opsi[f.key]" />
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
      <template #footer>
        <div class="kaki">
          <p v-if="galat && tabDialog === 'data'" class="galat" role="alert">{{ galat }}</p>
          <p v-else-if="entitas.detail && !form.id" class="redup catatan">
            Simpan dulu, lalu {{ entitas.detail === 'alat' ? 'atur mapping kode alat' : 'atur nilai rujukan atau anggota panel' }}.
          </p>
          <div class="tombol">
            <NButton @click="terbuka = false">Tutup</NButton>
            <NButton v-if="tabDialog === 'data'" type="primary" attr-type="submit" :form="idForm" :loading="menyimpan">Simpan</NButton>
          </div>
        </div>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.alat { display: flex; gap: 0.75rem; margin-bottom: 0.9rem; }
.cari { max-width: 320px; }
.kaki { display: flex; align-items: center; gap: 1rem; }
.galat { color: var(--critical); margin: 0; }
.catatan { margin: 0; }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; margin-left: auto; flex: none; }
</style>
