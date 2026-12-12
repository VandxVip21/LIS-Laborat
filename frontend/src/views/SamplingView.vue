<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { HasilScan, OrderSampling } from '@/api/tipe'
import { jam, NAMA_STATUS_SPESIMEN } from '@/lib/format'
import KolomScan from '@/components/KolomScan.vue'

const router = useRouter()
const pesan = useMessage()
const daftar = ref<OrderSampling[]>([])
const sibuk = ref(false)
const terakhir = ref<HasilScan | null>(null)
let jeda: ReturnType<typeof setInterval>

async function muat(latar = false) { daftar.value = await get<OrderSampling[]>('/sampling/daftar', { latar }) }
onMounted(() => { muat(); jeda = setInterval(() => muat(true), 30_000) })
onBeforeUnmount(() => clearInterval(jeda))

async function ambil(barcode: string) {
  sibuk.value = true
  try {
    terakhir.value = await post<HasilScan>('/spesimen/ambil', { barcode })
    pesan.success(`${terakhir.value.spesimen.barcode} dicatat diambil.`)
    await muat()
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    sibuk.value = false
  }
}

function cetakLabel(id: number) {
  window.open(router.resolve({ name: 'cetak-label', params: { id } }).href, '_blank')
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Sampling</h1>
      <p>Order hari ini dan kemarin yang tabungnya belum semua diambil. CITO di atas. Diperbarui tiap 30 detik.</p>
    </header>
    <section class="panel isi-scan">
      <KolomScan label="Scan tabung setelah sampel diambil" :sibuk="sibuk" @scan="ambil" />
      <p v-if="terakhir" class="terakhir">
        Terakhir: <span class="kode">{{ terakhir.spesimen.barcode }}</span> {{ terakhir.spesimen.tipe_nama }},
        {{ terakhir.spesimen.pasien_nama }}
      </p>
    </section>

    <p v-if="!daftar.length" class="redup">Tidak ada order yang menunggu sampling.</p>
    <article v-for="o in daftar" :key="o.id" class="panel order" :class="{ 'is-cito': o.prioritas === 'CITO' }">
      <header>
        <div class="identitas">
          <span v-if="o.prioritas === 'CITO'" class="cito">CITO</span>
          <span class="kode">{{ o.no_lab }}</span>
          <strong>{{ o.pasien_nama }}</strong>
          <span class="redup">{{ o.no_rm }}<template v-if="o.unit_nama">, {{ o.unit_nama }}</template>, order {{ jam(o.tgl_order) }}</span>
        </div>
        <div class="aksi">
          <NButton size="small" @click="cetakLabel(o.id)">Cetak label</NButton>
          <NButton size="small" quaternary @click="router.push({ name: 'order-detail', params: { id: o.id } })">Detail</NButton>
        </div>
      </header>
      <ul class="tabung">
        <li v-for="s in o.spesimen.filter((x) => x.status !== 'DITOLAK')" :key="s.id" :class="`st-${s.status}`">
          <span class="kode">{{ s.barcode }}</span>
          <span>{{ s.tipe_nama }} <span class="redup">({{ s.warna_tabung }})</span></span>
          <span class="status">{{ NAMA_STATUS_SPESIMEN[s.status] }}<template v-if="s.waktu_ambil"> {{ jam(s.waktu_ambil) }}</template></span>
          <NButton v-if="s.status === 'MENUNGGU'" size="tiny" :disabled="sibuk" @click="ambil(s.barcode)">Sudah diambil</NButton>
        </li>
      </ul>
    </article>
  </div>
</template>

<style scoped>
.isi-scan { padding: 1rem 1.1rem; margin-bottom: 1.2rem; max-width: 760px; }
.terakhir { margin: 0.6rem 0 0; color: var(--ink-2); }
.order { padding: 0.75rem 1rem; margin-bottom: 0.7rem; border-left: 4px solid var(--rule); }
.order.is-cito { border-left-color: var(--critical); }
.order header { display: flex; justify-content: space-between; gap: 1rem; align-items: center; flex-wrap: wrap; }
.identitas { display: flex; gap: 0.8rem; align-items: baseline; flex-wrap: wrap; }
.aksi { display: flex; gap: 0.3rem; }
.tabung { list-style: none; padding: 0; margin: 0.55rem 0 0; }
.tabung li { display: grid; grid-template-columns: 150px 1fr 170px 120px; gap: 0.8rem; align-items: center; padding: 0.3rem 0; border-top: 1px solid var(--rule-2); }
.st-DIAMBIL .status, .st-DITERIMA .status { color: var(--good); font-weight: 700; }
</style>
