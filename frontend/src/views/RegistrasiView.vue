<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NForm, NFormItem, NInput, NRadioButton, NRadioGroup, NSelect, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { OrderDetail, Pasien, Ref } from '@/api/tipe'
import { tanggal } from '@/lib/format'
import CariPasien from '@/components/CariPasien.vue'
import PilihPemeriksaan from '@/components/PilihPemeriksaan.vue'

const router = useRouter()
const pesan = useMessage()
const pasien = ref<Pasien | null>(null)
const tes = ref<number[]>([])
const order = ref({ dokter_pengirim_id: null as number | null, unit_id: null as number | null, penjamin_id: null as number | null,
  prioritas: 'RUTIN', sumber: 'MANUAL', diagnosa_klinis: '', no_rawat: '', catatan: '' })
const opsi = ref<Record<string, { label: string; value: number }[]>>({ dokter: [], unit: [], penjamin: [] })
const galat = ref('')
const menyimpan = ref(false)

onMounted(async () => {
  for (const k of ['dokter', 'unit', 'penjamin']) {
    const rows = await get<(Ref & { aktif?: boolean })[]>(`/master/${k}`)
    opsi.value[k] = rows.filter((r) => r.aktif !== false).map((r) => ({ label: r.nama, value: r.id }))
  }
})

async function simpan() {
  galat.value = ''
  menyimpan.value = true
  try {
    const o = order.value
    const d = await post<OrderDetail>('/order', {
      pasien_id: pasien.value!.id, test_ids: tes.value, ...o,
      diagnosa_klinis: o.diagnosa_klinis || null, no_rawat: o.no_rawat || null, catatan: o.catatan || null,
    })
    pesan.success(`Order ${d.no_lab} tersimpan.`)
    router.push({ name: 'order-detail', params: { id: d.id } })
  } catch (e) {
    galat.value = (e as Error).message
  } finally {
    menyimpan.value = false
  }
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Registrasi</h1>
      <p>Daftarkan order pemeriksaan untuk pasien yang datang ke lab.</p>
    </header>

    <section class="panel langkah">
      <h2><span class="no">1</span> Pasien</h2>
      <div v-if="pasien" class="terpilih">
        <div>
          <strong class="nama">{{ pasien.nama }}</strong>
          <span class="kode">{{ pasien.no_rm }}</span>
          <span>{{ pasien.jk === 'L' ? 'Laki-laki' : 'Perempuan' }}, {{ pasien.umur }} (lahir {{ tanggal(pasien.tgl_lahir) }})</span>
        </div>
        <NButton size="small" @click="pasien = null">Ganti pasien</NButton>
      </div>
      <CariPasien v-else @pilih="pasien = $event" />
    </section>

    <section class="panel langkah" :class="{ redam: !pasien }">
      <h2><span class="no">2</span> Pemeriksaan</h2>
      <PilihPemeriksaan v-if="pasien" v-model="tes" />
      <p v-else class="redup">Pilih pasien dulu.</p>
    </section>

    <section class="panel langkah" :class="{ redam: !pasien || !tes.length }">
      <h2><span class="no">3</span> Data order</h2>
      <NForm v-if="pasien && tes.length" label-placement="left" label-width="150" @submit.prevent="simpan" class="form">
        <NFormItem label="Prioritas" :show-feedback="false" class="baris">
          <NRadioGroup v-model:value="order.prioritas">
            <NRadioButton value="RUTIN">Rutin</NRadioButton><NRadioButton value="CITO">CITO</NRadioButton>
          </NRadioGroup>
        </NFormItem>
        <NFormItem label="Dokter pengirim" :show-feedback="false" class="baris"><NSelect v-model:value="order.dokter_pengirim_id" :options="opsi.dokter" filterable clearable /></NFormItem>
        <NFormItem label="Unit / ruangan" :show-feedback="false" class="baris"><NSelect v-model:value="order.unit_id" :options="opsi.unit" filterable clearable /></NFormItem>
        <NFormItem label="Penjamin" :show-feedback="false" class="baris"><NSelect v-model:value="order.penjamin_id" :options="opsi.penjamin" filterable clearable /></NFormItem>
        <NFormItem label="Asal pasien" :show-feedback="false" class="baris">
          <NRadioGroup v-model:value="order.sumber">
            <NRadioButton value="MANUAL">Rumah sakit</NRadioButton><NRadioButton value="MCU">MCU</NRadioButton>
            <NRadioButton value="RUJUKAN_LUAR">Rujukan luar</NRadioButton>
          </NRadioGroup>
        </NFormItem>
        <NFormItem label="No. rawat" :show-feedback="false" class="baris"><NInput v-model:value="order.no_rawat" placeholder="Opsional" /></NFormItem>
        <NFormItem label="Diagnosa klinis" :show-feedback="false" class="baris"><NInput v-model:value="order.diagnosa_klinis" /></NFormItem>
        <NFormItem label="Catatan" :show-feedback="false" class="baris"><NInput v-model:value="order.catatan" type="textarea" :autosize="{ minRows: 1 }" /></NFormItem>
        <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
        <div class="tombol">
          <NButton type="primary" size="large" attr-type="submit" :loading="menyimpan">Simpan order</NButton>
        </div>
      </NForm>
      <p v-else class="redup">Pilih pemeriksaan dulu.</p>
    </section>
  </div>
</template>

<style scoped>
.langkah { padding: 1rem 1.2rem 1.2rem; margin-bottom: 1rem; max-width: 1100px; }
.langkah h2 { margin-bottom: 0.8rem; display: flex; align-items: center; gap: 0.55rem; }
.no { display: inline-grid; place-items: center; width: 1.6rem; height: 1.6rem; border-radius: 50%; background: var(--ink); color: #fff; font-size: 0.85rem; }
.redam .no { background: var(--rule); color: var(--ink-3); }
.redam h2 { color: var(--ink-3); }
.terpilih { display: flex; justify-content: space-between; align-items: center; gap: 1rem; background: var(--steel-bg); border-radius: 4px; padding: 0.7rem 0.9rem; }
.terpilih > div { display: flex; gap: 1rem; align-items: baseline; flex-wrap: wrap; }
.nama { font-size: 1.1rem; }
.form { max-width: 720px; }
.baris { margin-bottom: 0.6rem; }
.galat { color: var(--critical); }
.tombol { display: flex; justify-content: flex-end; }
</style>
