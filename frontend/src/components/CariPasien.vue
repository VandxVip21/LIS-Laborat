<script setup lang="ts">
import { ref, watch } from 'vue'
import { NButton, NCheckbox, NDatePicker, NForm, NFormItem, NInput, NRadioButton, NRadioGroup } from 'naive-ui'
import { GalatApi, get, post } from '@/api/client'
import type { Pasien } from '@/api/tipe'
import { tanggal } from '@/lib/format'

const emit = defineEmits<{ pilih: [Pasien] }>()
const q = ref('')
const hasil = ref<Pasien[]>([])
const dicari = ref(false)
const modeBaru = ref(false)
const galat = ref('')
interface Mirip { id: number; no_rm: string; nama: string; jk: string; tgl_lahir: string }
/** Pasien yang mungkin orang yang sama (NIK sama, atau nama + tanggal lahir sama), dari server. */
const mirip = ref<{ teks: string; daftar: Mirip[] } | null>(null)
const baru = ref({ no_rm: '', luar: false, nama: '', jk: 'P' as 'L' | 'P', tgl_lahir: null as number | null, nik: '', no_hp: '', alamat: '' })

let tunda: ReturnType<typeof setTimeout>
watch(q, (v) => {
  clearTimeout(tunda)
  if (!v.trim()) { hasil.value = []; dicari.value = false; return }
  tunda = setTimeout(async () => {
    hasil.value = await get<Pasien[]>(`/pasien?q=${encodeURIComponent(v.trim())}`)
    dicari.value = true
  }, 300)
})

function mulaiBaru() {
  modeBaru.value = true
  galat.value = ''
  const v = q.value.trim()
  if (/^\d{16}$/.test(v)) baru.value.nik = v
  else if (/^[\dA-Z-]{3,15}$/i.test(v) && /\d/.test(v)) baru.value.no_rm = v
  else baru.value.nama = v
}

async function simpanBaru(konfirmasi_baru = false) {
  galat.value = ''
  const b = baru.value
  try {
    const tgl = b.tgl_lahir ? new Date(b.tgl_lahir) : null
    const iso = tgl ? `${tgl.getFullYear()}-${String(tgl.getMonth() + 1).padStart(2, '0')}-${String(tgl.getDate()).padStart(2, '0')}` : null
    const p = await post<Pasien>('/pasien', { ...b, no_rm: b.luar ? null : b.no_rm.trim() || null, tgl_lahir: iso,
      nik: b.nik.trim() || null, no_hp: b.no_hp.trim() || null, alamat: b.alamat.trim() || null, konfirmasi_baru })
    modeBaru.value = false
    mirip.value = null
    emit('pilih', p)
  } catch (e) {
    if (e instanceof GalatApi && e.kode === 'PASIEN_MIRIP') {
      mirip.value = { teks: e.message, daftar: (e.ekstra.mirip as Mirip[]) ?? [] }
      return
    }
    galat.value = (e as Error).message
  }
}

async function pakaiYangAda(m: Mirip) {
  const p = (await get<Pasien[]>(`/pasien?q=${encodeURIComponent(m.no_rm)}`)).find((x) => x.id === m.id)
  if (!p) return
  mirip.value = null
  modeBaru.value = false
  emit('pilih', p)
}
</script>

<template>
  <div>
    <template v-if="!modeBaru">
      <NInput v-model:value="q" size="large" placeholder="No. RM, NIK, atau nama pasien" clearable autofocus />
      <ul v-if="hasil.length" class="daftar">
        <li v-for="p in hasil" :key="p.id">
          <button type="button" @click="emit('pilih', p)">
            <strong>{{ p.nama }}</strong>
            <span class="kode">{{ p.no_rm }}</span>
            <span>{{ p.jk === 'L' ? 'Laki-laki' : 'Perempuan' }}, {{ p.umur }}</span>
            <span class="redup">lahir {{ tanggal(p.tgl_lahir) }}</span>
          </button>
        </li>
      </ul>
      <p v-else-if="dicari" class="redup kosong">Tidak ada pasien dengan kata kunci itu.</p>
      <NButton class="tambah" @click="mulaiBaru">Daftarkan pasien baru</NButton>
    </template>
    <NForm v-else label-placement="left" label-width="140" @submit.prevent="simpanBaru()" class="form-baru">
      <NFormItem label="No. RM" :show-feedback="false" class="baris">
        <NInput v-model:value="baru.no_rm" :disabled="baru.luar" placeholder="Nomor rekam medis RS" />
      </NFormItem>
      <NFormItem label=" " :show-feedback="false" class="baris">
        <NCheckbox v-model:checked="baru.luar">Pasien luar / MCU tanpa No. RM (nomor dibuat otomatis)</NCheckbox>
      </NFormItem>
      <NFormItem label="Nama" required :show-feedback="false" class="baris"><NInput v-model:value="baru.nama" /></NFormItem>
      <NFormItem label="Jenis kelamin" required :show-feedback="false" class="baris">
        <NRadioGroup v-model:value="baru.jk">
          <NRadioButton value="P">Perempuan</NRadioButton><NRadioButton value="L">Laki-laki</NRadioButton>
        </NRadioGroup>
      </NFormItem>
      <NFormItem label="Tanggal lahir" required :show-feedback="false" class="baris">
        <NDatePicker v-model:value="baru.tgl_lahir" type="date" format="dd-MM-yyyy" placeholder="hh-bb-tttt"
          :is-date-disabled="(t: number) => t > Date.now()" />
      </NFormItem>
      <NFormItem label="NIK" :show-feedback="false" class="baris"><NInput v-model:value="baru.nik" maxlength="16" placeholder="16 digit" /></NFormItem>
      <NFormItem label="No. HP" :show-feedback="false" class="baris"><NInput v-model:value="baru.no_hp" /></NFormItem>
      <NFormItem label="Alamat" :show-feedback="false" class="baris"><NInput v-model:value="baru.alamat" /></NFormItem>
      <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
      <section v-if="mirip" class="mirip" role="alert">
        <p><strong>{{ mirip.teks }}</strong></p>
        <ul>
          <li v-for="m in mirip.daftar" :key="m.id">
            <span><strong>{{ m.nama }}</strong> <span class="kode">{{ m.no_rm }}</span>
              {{ m.jk === 'L' ? 'laki-laki' : 'perempuan' }}, lahir {{ tanggal(m.tgl_lahir) }}</span>
            <NButton size="small" type="primary" @click="pakaiYangAda(m)">Pakai pasien ini</NButton>
          </li>
        </ul>
        <NButton size="small" quaternary @click="simpanBaru(true)">Orang lain, tetap daftarkan baru</NButton>
      </section>
      <div class="tombol">
        <NButton @click="modeBaru = false">Kembali ke pencarian</NButton>
        <NButton type="primary" attr-type="submit" :disabled="!baru.nama || !baru.tgl_lahir || (!baru.no_rm && !baru.luar)">Simpan pasien</NButton>
      </div>
    </NForm>
  </div>
</template>

<style scoped>
.daftar { list-style: none; padding: 0; margin: 0.6rem 0 0; border: 1px solid var(--rule); border-radius: 4px; max-height: 300px; overflow-y: auto; }
.daftar li + li { border-top: 1px solid var(--rule-2); }
.daftar button { all: unset; box-sizing: border-box; width: 100%; display: grid; grid-template-columns: 1.6fr 1fr 1.4fr 1fr; gap: 0.6rem;
  padding: 0.55rem 0.75rem; cursor: pointer; align-items: baseline; }
.daftar button:hover, .daftar button:focus-visible { background: var(--steel-bg); }
.kosong { margin: 0.6rem 0 0; }
.tambah { margin-top: 0.75rem; }
.baris { margin-bottom: 0.55rem; }
.galat { color: var(--critical); }
.mirip { background: var(--warning-bg); border: 1px solid #f1d38a; border-radius: 4px; padding: 0.6rem 0.8rem; margin-bottom: 0.7rem; }
.mirip p { margin: 0 0 0.4rem; }
.mirip ul { list-style: none; padding: 0; margin: 0 0 0.4rem; }
.mirip li { display: flex; justify-content: space-between; align-items: center; gap: 0.6rem; padding: 0.3rem 0; border-top: 1px solid #f1d38a; }
.tombol { display: flex; gap: 0.5rem; justify-content: flex-end; }
</style>
