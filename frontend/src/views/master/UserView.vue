<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue'
import { NButton, NDataTable, NForm, NFormItem, NInput, NModal, NSelect, NSwitch, useMessage, type DataTableColumns } from 'naive-ui'
import { GalatApi, get, post, put } from '@/api/client'
import { tanggalJam } from '@/lib/format'
import { CONTOH_NO_WA, KODE_GALAT_NO_WA, periksaNoWa, samarkanNoWa } from '@/lib/noWa'
import { NAMA_PERAN } from '@/lib/peran'
import { LEBAR, lebarGulir } from '@/lib/tabel'
import type { Peran } from '@/api/tipe'

interface User { id: number; username: string; nama: string; peran: string; no_sip: string | null; no_wa: string | null
  aktif: boolean; wajib_ganti_password: boolean; terakhir_login: string | null; terkunci: boolean }
const PERAN = [
  { label: 'Administrator', value: 'ADMIN' }, { label: 'Petugas sampling', value: 'SAMPLING' },
  { label: 'Analis', value: 'ANALIS' }, { label: 'Koordinator lab (akses analis + inventory penuh)', value: 'KOORDINATOR' },
  { label: 'Admin logistik (hanya inventory)', value: 'LOGISTIK' },
  { label: 'Dokter Sp.PK', value: 'DOKTER_PK' }, { label: 'Kasir', value: 'KASIR' },
]
const namaPeran = (v: string) => NAMA_PERAN[v as Peran] ?? v

const pesan = useMessage()
const data = ref<User[]>([])
const terbuka = ref(false)
const form = ref<Partial<User> & { password?: string }>({})
const galat = ref('')
/** Galat isian No. HP WhatsApp: tampil di bawah kolomnya, bukan di bawah form. */
const galatWa = ref('')
const isiWa = computed(() => form.value.peran === 'DOKTER_PK')
const BANTUAN_WA = 'Untuk pemberitahuan nilai kritis dan validasi lewat WhatsApp. Kosongkan bila belum ada: tanpa nomor, '
  + 'dokter tidak bisa dikirimi WhatsApp.'
/** Akun Dokter PK yang punya nomor dan perannya sedang diganti: backend melepas nomornya saat disimpan. */
const waDilepas = computed(() => (form.value.id && !isiWa.value ? samarkanNoWa(form.value.no_wa) : null))

function cekWa() {
  const h = periksaNoWa(form.value.no_wa)
  galatWa.value = h.ok ? '' : h.pesan
  return h
}
function ubahWa(v: string) {
  form.value.no_wa = v
  if (galatWa.value) cekWa() // galat hilang begitu nomor sudah benar; tidak menegur selama masih mengetik
}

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

async function aksi(u: User, jalur: 'buka-kunci', teks: string) {
  try {
    await post(`/users/${u.id}/${jalur}`)
    pesan.success(teks)
    muat()
  } catch (e) {
    pesan.error((e as Error).message)
  }
}

// T-06, pola tabel bersama (src/lib/tabel.ts). Tabel ini bertata letak auto (tanpa max-height): kolom berlebar
// tetap tidak ikut melebar, sisa ruang untuk Nama dan Status. Username, No. SIP, No. WhatsApp, dan waktu tidak dilipat.
const kolom: DataTableColumns<User> = [
  { key: 'username', title: 'Username', width: 120, fixed: 'left', render: (r) => h('span', { class: 'kode satu-baris' }, r.username) },
  { key: 'nama', title: 'Nama' },
  { key: 'peran', title: 'Peran', width: 140, render: (r) => namaPeran(r.peran) },
  { key: 'no_sip', title: 'No. SIP', width: 150, render: (r) => h('span', { class: 'satu-baris' }, r.no_sip ?? '') },
  // Selalu tersamar di tabel (layar bisa terlihat orang lain); nomor lengkap hanya di form ubah.
  { key: 'no_wa', title: 'No. WhatsApp', width: 150, render: (r) => h('span', { class: 'satu-baris' }, samarkanNoWa(r.no_wa) ?? '—') },
  { key: 'aktif', title: 'Status', render: (r) => (r.aktif ? (r.terkunci ? h('span', { class: 'terkunci' }, 'Terkunci') : r.wajib_ganti_password ? 'Aktif, belum ganti password' : 'Aktif') : 'Nonaktif') },
  { key: 'terakhir_login', title: 'Terakhir masuk', width: LEBAR.tanggalJam, render: (r) => h('span', { class: ['satu-baris', tidakDipakai(r) ? 'lama' : ''] },
      r.terakhir_login ? tanggalJam(r.terakhir_login) : 'Belum pernah') },
  // Lebar 1 px: kolom menyusut sampai selebar tombolnya (Ubah, atau Ubah + Buka kunci bila ada akun terkunci).
  // Username tetap di kiri dan aksi tetap di kanan saat tabel digulir mendatar (layar sempit).
  { key: 'aksi', title: '', width: 1, fixed: 'right', render: (r) => h('div', { class: 'aksi-baris' }, [
      h(NButton, { size: 'small', quaternary: true, onClick: () => buka(r) }, () => 'Ubah'),
      r.terkunci ? h(NButton, { size: 'small', quaternary: true, onClick: () => aksi(r, 'buka-kunci', `Akun ${r.username} dibuka.`) }, () => 'Buka kunci') : null,
    ]) },
]
/** Di bawah lebar ini tabel bergulir mendatar di dalam wadahnya, halaman tidak melebar. */
const lebarTabel = lebarGulir([120, undefined, 140, 150, 150, undefined, LEBAR.tanggalJam, LEBAR.aksiUbah])

function buka(u?: User) {
  galat.value = ''
  galatWa.value = ''
  form.value = u ? { ...u, password: '' } : { peran: 'ANALIS', aktif: true, password: '' }
  terbuka.value = true
}

async function simpan() {
  galat.value = ''
  const f = form.value
  // Isian hanya ada untuk Dokter PK. Peran lain tidak mengirim no_wa: backend menolak nomor untuk peran lain,
  // dan melepas nomor akun yang perannya diganti dari Dokter PK.
  let wa = {}
  if (isiWa.value) {
    const h = cekWa()
    if (!h.ok) return
    wa = { no_wa: h.nomor }
  }
  try {
    if (f.id) {
      await put(`/users/${f.id}`, { nama: f.nama, peran: f.peran, aktif: f.aktif, no_sip: f.no_sip || null, ...wa,
        ...(f.password ? { password: f.password } : {}) })
    } else {
      await post('/users', { username: f.username, nama: f.nama, peran: f.peran, password: f.password, no_sip: f.no_sip || null, ...wa })
    }
    pesan.success('Akun disimpan. Pengguna wajib mengganti password saat masuk.')
    terbuka.value = false
    muat()
  } catch (e) {
    if (e instanceof GalatApi && KODE_GALAT_NO_WA.includes(e.kode ?? '') && isiWa.value) galatWa.value = e.message
    else galat.value = (e as Error).message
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
      <NDataTable class="tabel-data" :columns="kolom" :data="tampil" size="small" :row-key="(r: User) => r.id" :scroll-x="lebarTabel" />
    </section>
    <NModal v-model:show="terbuka" preset="card" :title="form.id ? 'Ubah pengguna' : 'Tambah pengguna'" style="width: min(520px, 96vw)">
      <NForm label-placement="left" label-width="150" @submit.prevent="simpan">
        <NFormItem label="Username" required><NInput v-model:value="form.username" :disabled="!!form.id" /></NFormItem>
        <NFormItem label="Nama lengkap" required><NInput v-model:value="form.nama" /></NFormItem>
        <NFormItem label="Peran" required :class="{ 'isian-wa': waDilepas }" :validation-status="waDilepas ? 'warning' : undefined">
          <NSelect v-model:value="form.peran" :options="PERAN" />
          <template v-if="waDilepas" #feedback>
            <span id="peringatan-peran-wa" role="status">Nomor WhatsApp akun ini ({{ waDilepas }}) akan dilepas saat
              disimpan: hanya akun Dokter PK yang menyimpan nomor WhatsApp.</span>
          </template>
        </NFormItem>
        <NFormItem label="No. SIP"><NInput :value="form.no_sip ?? ''" @update:value="form.no_sip = $event" /></NFormItem>
        <NFormItem v-if="isiWa" class="isian-wa" label="No. HP WhatsApp" :validation-status="galatWa ? 'error' : undefined">
          <NInput :value="form.no_wa ?? ''" :placeholder="CONTOH_NO_WA" @update:value="ubahWa" @blur="cekWa"
            :input-props="{ inputmode: 'tel', autocomplete: 'off', 'aria-invalid': galatWa ? 'true' : 'false', 'aria-describedby': 'bantuan-wa' }" />
          <template #feedback>
            <span id="bantuan-wa" :role="galatWa ? 'alert' : undefined">{{ galatWa || BANTUAN_WA }}</span>
          </template>
        </NFormItem>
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
:deep(.aksi-baris) { display: flex; gap: 0.2rem; flex-wrap: nowrap; }
.galat { color: var(--critical); }
/* Bantuan dan galat nomor WhatsApp bisa 2–3 baris: beri jarak supaya tidak menempel ke isian berikutnya. */
.isian-wa :deep(.n-form-item-feedback-wrapper) { line-height: 1.35; padding-bottom: 0.6rem; }
/* Oranye bawaan status warning terlalu pucat untuk teks di atas putih. */
#peringatan-peran-wa { color: var(--warning-ink); }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; }
</style>
