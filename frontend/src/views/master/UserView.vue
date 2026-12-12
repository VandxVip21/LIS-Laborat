<script setup lang="ts">
import { h, onMounted, ref } from 'vue'
import { NButton, NDataTable, NForm, NFormItem, NInput, NModal, NSelect, NSwitch, useMessage, type DataTableColumns } from 'naive-ui'
import { get, post, put } from '@/api/client'

interface User { id: number; username: string; nama: string; peran: string; no_sip: string | null; aktif: boolean; wajib_ganti_password: boolean }
const PERAN = [
  { label: 'Administrator', value: 'ADMIN' }, { label: 'Petugas sampling', value: 'SAMPLING' },
  { label: 'Analis', value: 'ANALIS' }, { label: 'Dokter Sp.PK', value: 'DOKTER_PK' }, { label: 'Kasir', value: 'KASIR' },
]
const namaPeran = (v: string) => PERAN.find((p) => p.value === v)?.label ?? v

const pesan = useMessage()
const data = ref<User[]>([])
const terbuka = ref(false)
const form = ref<Partial<User> & { password?: string }>({})
const galat = ref('')

async function muat() { data.value = await get<User[]>('/users') }
onMounted(muat)

const kolom: DataTableColumns<User> = [
  { key: 'username', title: 'Username', render: (r) => h('span', { class: 'kode' }, r.username) },
  { key: 'nama', title: 'Nama' },
  { key: 'peran', title: 'Peran', render: (r) => namaPeran(r.peran) },
  { key: 'no_sip', title: 'No. SIP' },
  { key: 'aktif', title: 'Status', render: (r) => (r.aktif ? (r.wajib_ganti_password ? 'Aktif, belum ganti password' : 'Aktif') : 'Nonaktif') },
  { key: 'aksi', title: '', width: 80, render: (r) => h(NButton, { size: 'small', quaternary: true, onClick: () => buka(r) }, () => 'Ubah') },
]

function buka(u?: User) {
  galat.value = ''
  form.value = u ? { ...u, password: '' } : { peran: 'ANALIS', aktif: true, password: '' }
  terbuka.value = true
}

async function simpan() {
  galat.value = ''
  try {
    const f = form.value
    if (f.id) {
      await put(`/users/${f.id}`, { nama: f.nama, peran: f.peran, aktif: f.aktif, no_sip: f.no_sip || null, ...(f.password ? { password: f.password } : {}) })
    } else {
      await post('/users', { username: f.username, nama: f.nama, peran: f.peran, password: f.password, no_sip: f.no_sip || null })
    }
    pesan.success('Akun disimpan. Pengguna wajib mengganti password saat masuk.')
    terbuka.value = false
    muat()
  } catch (e) {
    galat.value = (e as Error).message
  }
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Pengguna</h1>
      <p>Satu akun per orang. Nama dan No. SIP dokter tercetak di lembar hasil yang divalidasinya.</p>
    </header>
    <section class="panel isi">
      <div class="alat"><NButton type="primary" @click="buka()">Tambah pengguna</NButton></div>
      <NDataTable :columns="kolom" :data="data" size="small" :row-key="(r: User) => r.id" />
    </section>
    <NModal v-model:show="terbuka" preset="card" :title="form.id ? 'Ubah pengguna' : 'Tambah pengguna'" style="width: min(520px, 96vw)">
      <NForm label-placement="left" label-width="150" @submit.prevent="simpan">
        <NFormItem label="Username" required><NInput v-model:value="form.username" :disabled="!!form.id" /></NFormItem>
        <NFormItem label="Nama lengkap" required><NInput v-model:value="form.nama" /></NFormItem>
        <NFormItem label="Peran" required><NSelect v-model:value="form.peran" :options="PERAN" /></NFormItem>
        <NFormItem label="No. SIP"><NInput :value="form.no_sip ?? ''" @update:value="form.no_sip = $event" /></NFormItem>
        <NFormItem :label="form.id ? 'Reset password' : 'Password awal'" :required="!form.id"
          :feedback="form.id ? 'Kosongkan bila tidak direset' : 'Minimal 8 karakter, wajib diganti saat masuk pertama'">
          <NInput v-model:value="form.password" type="password" :input-props="{ autocomplete: 'new-password' }" />
        </NFormItem>
        <NFormItem v-if="form.id" label="Aktif"><NSwitch v-model:value="form.aktif" /></NFormItem>
        <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
        <div class="tombol">
          <NButton @click="terbuka = false">Batal</NButton>
          <NButton type="primary" attr-type="submit">Simpan</NButton>
        </div>
      </NForm>
    </NModal>
  </div>
</template>

<style scoped>
.isi { padding: 1rem; }
.alat { margin-bottom: 0.8rem; }
.galat { color: var(--critical); }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; }
</style>
