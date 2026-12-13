<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NButton, NInput, NInputNumber, NRadioButton, NRadioGroup, NSelect, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { Batch } from '@/api/inventory'
import { jumlah, tanggal } from '@/lib/format'
import { useSesi } from '@/stores/sesi'
import { useAcuan } from './opsi'

const sesi = useSesi()
const pesan = useMessage()
const acuan = useAcuan()
const analis = computed(() => sesi.punyaPeran('ADMIN', 'ANALIS'))
onMounted(() => acuan.muat('alat', 'barang', 'lokasi'))

/** Ambil batch dari kode label (scan) atau ketikan. */
async function cariBatch(kode: string): Promise<Batch | null> {
  try { return await get<Batch>(`/inventory/batch/${encodeURIComponent(kode.trim())}`) } catch (e) { pesan.error((e as Error).message); return null }
}

// 1. Kegiatan harian alat dari template.
const KEGIATAN = [{ value: 'STARTUP', label: 'Startup' }, { value: 'SHUTDOWN', label: 'Shutdown' }, { value: 'PRIMING', label: 'Priming' }, { value: 'CUCI', label: 'Cuci' }]
const tpl = ref<{ alat_id: number | null; kegiatan: string }>({ alat_id: null, kegiatan: 'STARTUP' })
const hasilTpl = ref<{ barang_id: number; qty: string; terpakai: string; tertunda: string }[] | null>(null)
async function catatTemplate() {
  try {
    hasilTpl.value = await post('/inventory/pakai/template', tpl.value)
    pesan.success('Pemakaian kegiatan alat dicatat.')
  } catch (e) { pesan.error((e as Error).message) }
}
const namaBarang = (id: number) => acuan.barang.value.find((b) => b.id === id)?.nama ?? `#${id}`

// 2. Pemakaian manual.
const JENIS = [
  { value: 'PAKAI_KALIBRASI', label: 'Kalibrasi' }, { value: 'PAKAI_QC', label: 'QC (di luar input QC)' },
  { value: 'PAKAI_RERUN', label: 'Run ulang (manual)' }, { value: 'PAKAI_HARIAN_ALAT', label: 'Harian alat (di luar template)' },
  { value: 'RUSAK', label: 'Rusak / tumpah / pecah' }, { value: 'KADALUARSA', label: 'Kedaluwarsa (dibuang)' },
  { value: 'RETUR', label: 'Retur ke vendor' },
]
const manual = ref({ cara: 'batch' as 'batch' | 'barang', kode: '', batch: null as Batch | null, barang_id: null as number | null,
  lokasi_id: null as number | null, alat_id: null as number | null, jenis: 'PAKAI_KALIBRASI', qty: null as number | null, alasan: '' })
const wajibAlasan = computed(() => ['RUSAK', 'KADALUARSA', 'RETUR'].includes(manual.value.jenis))
async function pilihBatchManual() { manual.value.batch = manual.value.kode ? await cariBatch(manual.value.kode) : null }
async function catatManual() {
  const m = manual.value
  try {
    await post('/inventory/pakai', {
      jenis: m.jenis, qty: m.qty, alasan: m.alasan.trim() || null,
      ...(m.cara === 'batch' ? { batch_id: m.batch?.id } : { barang_id: m.barang_id, lokasi_id: m.lokasi_id, alat_id: m.alat_id }),
    })
    pesan.success('Pemakaian dicatat di kartu stok.')
    manual.value = { ...m, kode: '', batch: null, qty: null, alasan: '' }
  } catch (e) { pesan.error((e as Error).message) }
}

// 3. Pindah lokasi.
const pindah = ref({ kode: '', batch: null as Batch | null, qty: null as number | null, lokasi_tujuan_id: null as number | null, alasan: '' })
async function pilihBatchPindah() {
  pindah.value.batch = pindah.value.kode ? await cariBatch(pindah.value.kode) : null
  if (pindah.value.batch) pindah.value.qty = Number(pindah.value.batch.qty)
}
async function simpanPindah() {
  const p = pindah.value
  try {
    const r = await post<{ kode: string }>('/inventory/pindah', { batch_id: p.batch?.id, qty: p.qty, lokasi_tujuan_id: p.lokasi_tujuan_id, alasan: p.alasan.trim() || null })
    pesan.success(`Dipindah. Batch di lokasi tujuan: ${r.kode}.`)
    pindah.value = { kode: '', batch: null, qty: null, lokasi_tujuan_id: null, alasan: '' }
  } catch (e) { pesan.error((e as Error).message) }
}
</script>

<template>
  <div>
    <p class="bantuan pengantar">Pemakaian untuk pasien, run ulang dari alat, QC, dan tabung dipotong otomatis dari hasil.
      Halaman ini untuk pemakaian lain yang tidak tercatat otomatis.</p>

    <section v-if="analis" class="bagian">
      <h2>Kegiatan harian alat</h2>
      <p class="bantuan">Memotong reagen sesuai template alat (diatur koordinator di Pengaturan). Bila stok kurang, dicatat sebagai pemakaian tertunda.</p>
      <div class="kisi-form">
        <label><span>Alat</span><NSelect v-model:value="tpl.alat_id" :options="acuan.opsiAlat()" placeholder="Pilih alat" /></label>
        <label><span>Kegiatan</span><NSelect v-model:value="tpl.kegiatan" :options="KEGIATAN" /></label>
        <div><NButton type="primary" :disabled="!tpl.alat_id" @click="catatTemplate">Catat pemakaian</NButton></div>
      </div>
      <table v-if="hasilTpl" class="tabel hasil">
        <thead><tr><th>Barang</th><th class="angka">Template</th><th class="angka">Terpotong</th><th class="angka">Tertunda</th></tr></thead>
        <tbody><tr v-for="h in hasilTpl" :key="h.barang_id"><td>{{ namaBarang(h.barang_id) }}</td><td class="angka">{{ jumlah(h.qty) }}</td>
          <td class="angka">{{ jumlah(h.terpakai) }}</td><td class="angka"><span v-if="Number(h.tertunda)" class="status kritis">{{ jumlah(h.tertunda) }}</span><span v-else>–</span></td></tr></tbody>
      </table>
    </section>

    <section v-if="analis" class="bagian">
      <h2>Pemakaian manual</h2>
      <div class="kisi-form">
        <label><span>Jenis</span><NSelect v-model:value="manual.jenis" :options="JENIS" /></label>
        <label><span>Sumber</span>
          <NRadioGroup v-model:value="manual.cara"><NRadioButton value="batch">Batch tertentu</NRadioButton><NRadioButton value="barang">Otomatis FEFO</NRadioButton></NRadioGroup>
        </label>
        <label v-if="manual.cara === 'batch'"><span>Kode batch (scan label)</span>
          <NInput v-model:value="manual.kode" placeholder="B0000001" @blur="pilihBatchManual" @keyup.enter="pilihBatchManual" /></label>
        <template v-else>
          <label><span>Barang</span><NSelect v-model:value="manual.barang_id" :options="acuan.opsiBarang()" filterable placeholder="Pilih barang" /></label>
          <label><span>Lokasi</span><NSelect v-model:value="manual.lokasi_id" :options="acuan.opsiLokasi()" clearable placeholder="Lokasi kerja alat" /></label>
          <label><span>Alat</span><NSelect v-model:value="manual.alat_id" :options="acuan.opsiAlat()" clearable placeholder="Tanpa alat" /></label>
        </template>
        <label><span>Jumlah{{ manual.batch ? ` (${manual.batch.satuan})` : '' }}</span><NInputNumber v-model:value="manual.qty" :min="0" :show-button="false" /></label>
        <label class="lebar"><span>Alasan{{ wajibAlasan ? '' : ' (opsional)' }}</span><NInput v-model:value="manual.alasan" placeholder="mis. kalibrasi glukosa setelah ganti lot" /></label>
      </div>
      <p v-if="manual.cara === 'batch' && manual.batch" class="bantuan">{{ manual.batch.barang }}, lot {{ manual.batch.no_lot }}, ED {{ tanggal(manual.batch.tgl_expired) }},
        {{ manual.batch.lokasi }}: sisa {{ jumlah(manual.batch.qty) }} {{ manual.batch.satuan }}</p>
      <div class="tombol-kanan">
        <NButton type="primary" :disabled="!manual.qty || (manual.cara === 'batch' ? !manual.batch : !manual.barang_id) || (wajibAlasan && manual.alasan.trim().length < 3)"
          @click="catatManual">Catat pemakaian</NButton>
      </div>
    </section>

    <section class="bagian">
      <h2>Pindah lokasi</h2>
      <p class="bantuan">Mis. dari gudang ke kulkas reagen dekat alat. Tercatat sebagai pindah keluar dan pindah masuk di kartu stok.</p>
      <div class="kisi-form">
        <label><span>Kode batch (scan label)</span><NInput v-model:value="pindah.kode" placeholder="B0000001" @blur="pilihBatchPindah" @keyup.enter="pilihBatchPindah" /></label>
        <label><span>Jumlah{{ pindah.batch ? ` (${pindah.batch.satuan})` : '' }}</span><NInputNumber v-model:value="pindah.qty" :min="0" :show-button="false" /></label>
        <label><span>Lokasi tujuan</span><NSelect v-model:value="pindah.lokasi_tujuan_id" :options="acuan.opsiLokasi().filter((l) => l.value !== pindah.batch?.lokasi_id)" placeholder="Pilih lokasi" /></label>
        <label><span>Catatan (opsional)</span><NInput v-model:value="pindah.alasan" /></label>
      </div>
      <p v-if="pindah.batch" class="bantuan">{{ pindah.batch.barang }}, lot {{ pindah.batch.no_lot }}, sekarang di {{ pindah.batch.lokasi }}: {{ jumlah(pindah.batch.qty) }} {{ pindah.batch.satuan }}</p>
      <div class="tombol-kanan">
        <NButton type="primary" :disabled="!pindah.batch || !pindah.qty || !pindah.lokasi_tujuan_id" @click="simpanPindah">Pindahkan</NButton>
      </div>
    </section>
  </div>
</template>

<style scoped>
.pengantar { margin: 0 0 0.4rem; }
.bagian:first-of-type { margin-top: 0.6rem; }
.hasil { margin-top: 0.9rem; max-width: 720px; }
.lebar { grid-column: span 2; }
</style>
