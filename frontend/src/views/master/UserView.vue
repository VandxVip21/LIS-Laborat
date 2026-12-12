<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue'
import { NButton, NDataTable, NForm, NFormItem, NInput, NModal, NSelect, NSwitch, useMessage, type DataTableColumns } from 'naive-ui'
import { get, post, put } from '@/api/client'
import { tanggalJam } from '@/lib/format'

interface User { id: number; username: string; nama: string; peran: string; no_sip: string | null; aktif: boolean; wajib_ganti_password: boolean
  terakhir_login: string | null; mfa_aktif: boolean; terkunci: boolean }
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

const batasHari = ref(90)
async function muat() { data.value = await get<User[]>('/users') }
onMounted(async () => {
  muat()
  const p = await get<Record<string, string>>('/pengaturan')
  batasHari.value = Number(p.batas_akun_tidak_aktif_hari) || 90
})
/** Akun aktif yang tidak dipakai melewati batas: kandidat dinonaktifkan pada tinjauan akses berkala. */
const tidakDipakai = (u: User) => u.aktif && (!u.terakhir_login || Date.now() - Date.parse(u.terakhir_login) > batasHari.value * 864e5)
const hanyaTidakDipakai = ref(false)
const tampil = computed(() => (hanyaTidakDipakai.value ? data.value.filter(tidakDipakai) : data.value))

async function aksi(u: User, jalur: 'buka-kunci' | 'reset-mfa', teks: string) {
  try {
    await post(`/users/${u.id}/${jalur}`)
    pesan.success(teks)
    muat()
  } catch (e) {
    pesan.error((e as Error).message)
  }
}

const kolom: DataTableColumns<User> = [
  { key: 'username', title: 'Username', render: (r) => h('span', { class: 'kode' }, r.username) },
  { key: 'nama', title: 'Nama' },
  { key: 'peran', title: 'Peran', render: (r) => namaPeran(r.peran) },
  { key: 'no_sip', title: 'No. SIP' },
  { key: 'aktif', title: 'Status', render: (r) => (r.aktif ? (r.terkunci ? h('span', { class: 'terkunci' }, 'Terkunci') : r.wajib_ganti_password ? 'Aktif, belum ganti password' : 'Aktif') : 'Nonaktif') },
  { key: 'mfa_aktif', title: 'Dua langkah', render: (r) => (r.mfa_aktif ? 'Aktif' : h('span', { class: 'redup' }, 'Belum')) },
  { key: 'terakhir_login', title: 'Terakhir masuk', render: (r) => h('span', { class: tidakDipakai(r) ? 'lama' : '' },
      r.terakhir_login ? tanggalJam(r.terakhir_login) : 'Belum pernah') },
  { key: 'aksi', title: '', width: 230, render: (r) => h('div', { class: 'aksi-baris' }, [
      h(NButton, { size: 'small', quaternary: true, onClick: () => buka(r) }, () => 'Ubah'),
      r.terkunci ? h(NButton, { size: 'small', quaternary: true, onClick: () => aksi(r, 'buka-kunci', `Akun ${r.username} dibuka.`) }, () => 'Buka kunci') : null,
      r.mfa_aktif ? h(NButton, { size: 'small', quaternary: true, onClick: () => aksi(r, 'reset-mfa', `Dua langkah ${r.username} direset. Ia mendaftar ulang saat masuk.`) }, () => 'Reset dua langkah') : null,
    ]) },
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
      <p>Satu akun per orang. Nama dan No. SIP dokter tercetak di lembar hasil yang divalidasinya.
        Tinjau daftar ini berkala: nonaktifkan akun pegawai yang sudah pindah atau tidak bekerja lagi.</p>
    </header>
    <section class="panel isi">
      <div class="alat">
        <NButton type="primary" @click="buka()">Tambah pengguna</NButton>
        <label class="saring"><NSwitch v-model:value="hanyaTidakDipakai" size="small" />
          Hanya akun aktif yang tidak dipakai lebih dari {{ batasHari }} hari ({{ data.filter(tidakDipakai).length }})</label>
      </div>
      <NDataTable :columns="kolom" :data="tampil" size="small" :row-key="(r: User) => r.id" />
    </section>
    <NModal v-model:show="terbuka" preset="card" :title="form.id ? 'Ubah pengguna' : 'Tambah pengguna'" style="width: min(520px, 96vw)">
      <NForm label-placement="left" label-width="150" @submit.prevent="simpan">
        <NFormItem label="Username" required><NInput v-model:value="form.username" :disabled="!!form.id" /></NFormItem>
        <NFormItem label="Nama lengkap" required><NInput v-model:value="form.nama" /></NFormItem>
        <NFormItem label="Peran" required><NSelect v-model:value="form.peran" :options="PERAN" /></NFormItem>
        <NFormItem label="No. SIP"><NInput :value="form.no_sip ?? ''" @update:value="form.no_sip = $event" /></NFormItem>
        <NFormItem :label="form.id ? 'Reset password' : 'Password awal'" :required="!form.id"
          :feedback="form.id ? 'Kosongkan bila tidak direset' : 'Minimal 10 karakter berisi huruf dan angka, wajib diganti saat masuk pertama'">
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
.alat { margin-bottom: 0.8rem; display: flex; align-items: center; gap: 1.2rem; flex-wrap: wrap; }
.saring { display: flex; align-items: center; gap: 0.5rem; color: var(--ink-2); }
:deep(.lama) { color: var(--warning-ink); font-weight: 700; }
:deep(.terkunci) { color: var(--critical); font-weight: 700; }
:deep(.aksi-baris) { display: flex; gap: 0.2rem; flex-wrap: wrap; }
.galat { color: var(--critical); }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; }
</style>
