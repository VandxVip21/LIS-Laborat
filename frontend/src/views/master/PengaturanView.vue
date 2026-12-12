<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { NButton, NForm, NFormItem, NInput, NSwitch, useMessage } from 'naive-ui'
import { get, put } from '@/api/client'

const pesan = useMessage()
const form = ref<Record<string, string>>({})
const galat = ref('')

onMounted(async () => { form.value = await get('/pengaturan') })

function pilihLogo(ev: Event) {
  const f = (ev.target as HTMLInputElement).files?.[0]
  if (!f) return
  if (f.size > 200 * 1024) { galat.value = 'Ukuran logo maksimal 200 KB.'; return }
  const r = new FileReader()
  r.onload = () => { form.value.rs_logo = String(r.result) }
  r.readAsDataURL(f)
}

async function simpan() {
  galat.value = ''
  try {
    form.value = await put('/pengaturan', form.value)
    pesan.success('Pengaturan disimpan.')
  } catch (e) {
    galat.value = (e as Error).message
  }
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Pengaturan</h1>
      <p>Kop lembar hasil, ukuran label tabung, dan aturan pengendalian lab.</p>
    </header>
    <section class="panel isi">
      <NForm label-placement="left" label-width="220" @submit.prevent="simpan" style="max-width: 720px">
        <NFormItem label="Nama rumah sakit / lab"><NInput v-model:value="form.rs_nama" /></NFormItem>
        <NFormItem label="Alamat"><NInput v-model:value="form.rs_alamat" type="textarea" :autosize="{ minRows: 2 }" /></NFormItem>
        <NFormItem label="Telepon"><NInput v-model:value="form.rs_telepon" /></NFormItem>
        <NFormItem label="Penanggung jawab lab"><NInput v-model:value="form.lab_penanggung_jawab" /></NFormItem>
        <NFormItem label="Logo (PNG/JPEG/SVG, maks 200 KB)">
          <div class="logo">
            <img v-if="form.rs_logo" :src="form.rs_logo" alt="Logo saat ini" />
            <input type="file" accept="image/png,image/jpeg,image/svg+xml" @change="pilihLogo" />
            <NButton v-if="form.rs_logo" size="small" quaternary @click="form.rs_logo = ''">Hapus logo</NButton>
          </div>
        </NFormItem>
        <NFormItem label="Ukuran label (mm)">
          <div class="ukuran">
            <NInput v-model:value="form.label_lebar_mm" style="width: 90px" /> <span>×</span>
            <NInput v-model:value="form.label_tinggi_mm" style="width: 90px" /> <span class="redup">lebar × tinggi</span>
          </div>
        </NFormItem>
        <h2 class="sub">Pengendalian</h2>
        <NFormItem label="Izinkan tanpa pemisahan tugas">
          <div class="kolom">
            <NSwitch :value="form.izinkan_tanpa_pemisahan_tugas === '1'"
              @update:value="(v: boolean) => (form.izinkan_tanpa_pemisahan_tugas = v ? '1' : '0')" />
            <span class="redup">Hanya untuk lab dengan satu petugas per shift. Setiap verifikasi atau validasi
              atas pekerjaan sendiri tetap dicatat di audit log.</span>
          </div>
        </NFormItem>
        <NFormItem label="Wajib verifikasi dua langkah">
          <div class="kolom">
            <NSwitch :value="form.wajib_mfa === '1'" @update:value="(v: boolean) => (form.wajib_mfa = v ? '1' : '0')" />
            <span class="redup">Untuk administrator dan dokter validator.</span>
          </div>
        </NFormItem>
        <NFormItem label="Validasi menunggu QC lulus">
          <div class="kolom">
            <NSwitch :value="form.wajib_qc === '1'" @update:value="(v: boolean) => (form.wajib_qc = v ? '1' : '0')" />
            <span class="redup">Pemeriksaan yang punya bahan kontrol aktif tidak bisa divalidasi sebelum QC hari ini diterima.</span>
          </div>
        </NFormItem>
        <NFormItem label="Batas lapor nilai kritis">
          <div class="ukuran"><NInput v-model:value="form.batas_lapor_kritis_menit" style="width: 90px" /> <span class="redup">menit</span></div>
        </NFormItem>
        <NFormItem label="Masa berlaku password">
          <div class="ukuran"><NInput v-model:value="form.masa_berlaku_password_hari" style="width: 90px" /> <span class="redup">hari (0 = tidak pernah kedaluwarsa)</span></div>
        </NFormItem>
        <NFormItem label="Akun dianggap tidak aktif setelah">
          <div class="ukuran"><NInput v-model:value="form.batas_akun_tidak_aktif_hari" style="width: 90px" /> <span class="redup">hari tanpa login</span></div>
        </NFormItem>
        <NFormItem label="Lama simpan spesimen">
          <div class="ukuran"><NInput v-model:value="form.lama_simpan_spesimen_hari" style="width: 90px" /> <span class="redup">hari sebelum boleh dimusnahkan</span></div>
        </NFormItem>
        <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
        <NButton type="primary" attr-type="submit">Simpan pengaturan</NButton>
      </NForm>
    </section>
  </div>
</template>

<style scoped>
.isi { padding: 1.2rem; }
.logo { display: flex; align-items: center; gap: 0.8rem; flex-wrap: wrap; }
.logo img { max-height: 56px; border: 1px solid var(--rule); padding: 4px; background: #fff; }
.ukuran { display: flex; align-items: center; gap: 0.5rem; }
.galat { color: var(--critical); }
.sub { font-size: 1rem; margin: 1.4rem 0 0.8rem; }
.kolom { display: flex; flex-direction: column; gap: 0.3rem; }
</style>
