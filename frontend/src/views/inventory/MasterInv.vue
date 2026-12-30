<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NButton, NSelect, useMessage } from 'naive-ui'
import { get, post, put } from '@/api/client'
import { jumlah, rupiah } from '@/lib/format'
import { LEBAR } from '@/lib/tabel'
import MasterTabel from '@/views/master/MasterTabel.vue'
import type { Entitas, Opsi } from '@/views/master/entitas'
import { useAcuan } from './opsi'

const pesan = useMessage()
const acuan = useAcuan()
const tes = ref<{ id: number; kode: string; nama: string; is_panel: boolean }[]>([])
const tipe = ref<{ id: number; kode: string; nama: string }[]>([])
onMounted(async () => {
  await acuan.muat('barang', 'lokasi', 'alat', 'kategori', 'supplier')
  tes.value = await get('/master/pemeriksaan')
  tipe.value = await get('/master/spesimen-tipe')
})

const ya = (v: unknown) => (v ? 'Ya' : 'Tidak')
const pilihan = (pasangan: [string, string][]): Opsi[] => pasangan.map(([value, label]) => ({ value, label }))
const namaDari = <T extends { id: number }>(daftar: T[], f: (x: T) => string) => (v: unknown) => {
  const x = daftar.find((d) => d.id === v)
  return x ? f(x) : v === null || v === undefined ? '–' : `#${v}`
}
const BASIS: [string, string][] = [['PER_PARAMETER', 'Per parameter'], ['PER_PANEL', 'Per panel (sekali per order)'],
  ['PER_SAMPEL_ALAT', 'Per sampel di alat'], ['PER_SPESIMEN', 'Per tabung'], ['PER_QC_RUN', 'Per run QC']]
const namaBasis = (v: unknown) => BASIS.find(([k]) => k === v)?.[1] ?? String(v)

const ENTITAS = computed<Entitas[]>(() => [
  {
    nama: 'barang', label: 'Barang', url: '/inventory/master/barang',
    kolom: [
      { key: 'kode', label: 'Kode', lebar: 140 }, { key: 'nama', label: 'Nama' },
      { key: 'kategori_id', label: 'Kategori', lebar: 130, format: namaDari(acuan.kategori.value, (k) => k.nama) },
      { key: 'satuan_pakai', label: 'Satuan', lebar: 150, format: (_v, b) => `${b.satuan_beli} isi ${jumlah(b.isi_per_satuan_beli as string)} ${b.satuan_pakai}` },
      { key: 'stok_minimum', label: 'Minimum', lebar: LEBAR.angka, format: (v) => jumlah(v as string) },
      { key: 'harga_terakhir', label: 'Harga terakhir', lebar: 120, format: (v) => (v ? rupiah(v as string) : '–') },
      { key: 'is_kso', label: 'KSO', format: ya, lebar: LEBAR.yaTidak }, { key: 'aktif', label: 'Aktif', format: ya, lebar: LEBAR.yaTidak },
    ],
    field: [
      { key: 'kode', label: 'Kode', jenis: 'teks', wajib: true },
      { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true },
      { key: 'kategori_id', label: 'Kategori', jenis: 'pilih', wajib: true, opsiDari: { url: '/inventory/master/kategori', label: (x) => String(x.nama) } },
      { key: 'merk', label: 'Merek', jenis: 'teks' },
      { key: 'alat_id', label: 'Untuk alat', jenis: 'pilih', opsiDari: { url: '/master/alat', label: (x) => String(x.nama) } },
      { key: 'supplier_utama_id', label: 'Supplier utama', jenis: 'pilih', opsiDari: { url: '/inventory/master/supplier', label: (x) => String(x.nama) } },
      { key: 'is_kso', label: 'Barang KSO (milik vendor)', jenis: 'saklar' },
      { key: 'satuan_beli', label: 'Satuan beli', jenis: 'teks', wajib: true, bantuan: 'mis. kit, box, botol' },
      { key: 'satuan_pakai', label: 'Satuan pakai', jenis: 'teks', wajib: true, bantuan: 'mis. tes, ml, pcs' },
      { key: 'isi_per_satuan_beli', label: 'Isi per satuan beli', jenis: 'desimal', wajib: true, bantuan: 'mis. 1 kit = 400 tes' },
      { key: 'stabilitas_buka_hari', label: 'Stabil setelah dibuka (hari)', jenis: 'angka', bantuan: 'Kosongkan bila ikut ED lot' },
      { key: 'suhu_simpan', label: 'Suhu simpan', jenis: 'pilih', wajib: true, opsi: pilihan([['RUANG', 'Suhu ruang'], ['DINGIN', 'Dingin 2–8 °C'], ['BEKU', 'Beku ≤ −15 °C']]) },
      { key: 'perlu_lot', label: 'Wajib lot dan ED saat diterima', jenis: 'saklar' },
      { key: 'stok_minimum', label: 'Stok minimum (satuan pakai)', jenis: 'desimal' },
      { key: 'lead_time_hari', label: 'Lead time (hari)', jenis: 'angka' },
      { key: 'harga_terakhir', label: 'Harga terakhir per satuan beli (Rp)', jenis: 'desimal' },
      { key: 'barcode', label: 'Barcode pabrik', jenis: 'teks' },
      { key: 'aktif', label: 'Aktif', jenis: 'saklar' },
    ],
    bawaan: { suhu_simpan: 'RUANG', perlu_lot: true, is_kso: false, stok_minimum: '0', lead_time_hari: 7, aktif: true, isi_per_satuan_beli: '1' },
  },
  {
    nama: 'aturan', label: 'Aturan pemakaian', url: '/inventory/master/aturan-pakai',
    kolom: [
      { key: 'barang_id', label: 'Barang', format: namaDari(acuan.barang.value, (b) => b.nama) },
      { key: 'basis', label: 'Dasar', lebar: 170, format: namaBasis },
      { key: 'qty_per_basis', label: 'Jumlah', lebar: 110, format: (v, b) => `${jumlah(v as string)} ${acuan.barang.value.find((x) => x.id === b.barang_id)?.satuan_pakai ?? ''}` },
      { key: 'test_id', label: 'Pemeriksaan', lebar: 120, format: namaDari(tes.value, (t) => t.kode) },
      { key: 'alat_id', label: 'Alat', format: namaDari(acuan.alat.value, (a) => a.nama) },
      { key: 'spesimen_tipe_id', label: 'Tabung', lebar: LEBAR.kode, format: namaDari(tipe.value, (t) => t.kode) },
      { key: 'aktif', label: 'Aktif', format: ya, lebar: LEBAR.yaTidak },
    ],
    field: [
      { key: 'barang_id', label: 'Barang', jenis: 'pilih', wajib: true, opsiDari: { url: '/inventory/master/barang', label: (x) => `${x.nama} (${x.satuan_pakai})` } },
      { key: 'basis', label: 'Dasar pemotongan', jenis: 'pilih', wajib: true, opsi: pilihan(BASIS) },
      { key: 'qty_per_basis', label: 'Jumlah per dasar (satuan pakai)', jenis: 'desimal', wajib: true },
      { key: 'test_id', label: 'Pemeriksaan', jenis: 'pilih', opsiDari: { url: '/master/pemeriksaan', label: (x) => `${x.kode} ${x.nama}` },
        tampilJika: (d) => d.basis !== 'PER_SPESIMEN', bantuan: 'Per parameter: parameter yang dihitung. Per panel: panelnya. Per run QC: parameter material QC.' },
      { key: 'alat_id', label: 'Hanya untuk alat', jenis: 'pilih', opsiDari: { url: '/master/alat', label: (x) => String(x.nama) },
        tampilJika: (d) => d.basis !== 'PER_SPESIMEN', bantuan: 'Wajib untuk per sampel di alat. Kosong = berlaku untuk input manual dan semua alat.' },
      { key: 'spesimen_tipe_id', label: 'Tipe tabung', jenis: 'pilih', opsiDari: { url: '/master/spesimen-tipe', label: (x) => `${x.kode} (${x.nama})` },
        tampilJika: (d) => d.basis === 'PER_SPESIMEN' },
      { key: 'catatan', label: 'Catatan', jenis: 'teks' },
      { key: 'aktif', label: 'Aktif', jenis: 'saklar' },
    ],
    bawaan: { basis: 'PER_PARAMETER', qty_per_basis: '1', aktif: true },
  },
  {
    nama: 'template', label: 'Template harian alat', url: '/inventory/master/template-harian',
    kolom: [
      { key: 'alat_id', label: 'Alat', lebar: 180, format: namaDari(acuan.alat.value, (a) => a.nama) },
      { key: 'kegiatan', label: 'Kegiatan', lebar: 120 },
      { key: 'barang_id', label: 'Barang', format: namaDari(acuan.barang.value, (b) => b.nama) },
      { key: 'qty', label: 'Jumlah', lebar: LEBAR.angka, format: (v) => jumlah(v as string) },
    ],
    field: [
      { key: 'alat_id', label: 'Alat', jenis: 'pilih', wajib: true, opsiDari: { url: '/master/alat', label: (x) => String(x.nama) } },
      { key: 'kegiatan', label: 'Kegiatan', jenis: 'pilih', wajib: true, opsi: pilihan([['STARTUP', 'Startup'], ['SHUTDOWN', 'Shutdown'], ['PRIMING', 'Priming'], ['CUCI', 'Cuci']]) },
      { key: 'barang_id', label: 'Barang', jenis: 'pilih', wajib: true, opsiDari: { url: '/inventory/master/barang', label: (x) => `${x.nama} (${x.satuan_pakai})` } },
      { key: 'qty', label: 'Jumlah (satuan pakai)', jenis: 'desimal', wajib: true },
    ],
    bawaan: { kegiatan: 'STARTUP' },
  },
  {
    nama: 'lokasi', label: 'Lokasi', url: '/inventory/master/lokasi',
    kolom: [
      { key: 'kode', label: 'Kode', lebar: 90 }, { key: 'nama', label: 'Nama' }, { key: 'jenis', label: 'Jenis', lebar: 110 },
      { key: 'suhu_min', label: 'Rentang suhu', lebar: 150, format: (v, b) => (v !== null && v !== undefined ? `${jumlah(v as string)} s.d. ${jumlah(b.suhu_max as string)} °C` : '–') },
      { key: 'wajib_log_suhu', label: 'Log suhu', format: ya, lebar: 90 }, { key: 'lokasi_kerja', label: 'Lokasi kerja', format: ya, lebar: 100 },
      { key: 'aktif', label: 'Aktif', format: ya, lebar: LEBAR.yaTidak },
    ],
    field: [
      { key: 'kode', label: 'Kode', jenis: 'teks', wajib: true }, { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true },
      { key: 'jenis', label: 'Jenis', jenis: 'pilih', wajib: true, opsi: pilihan([['GUDANG', 'Gudang'], ['KULKAS', 'Kulkas'], ['FREEZER', 'Freezer'], ['RUANG', 'Suhu ruang']]) },
      { key: 'suhu_min', label: 'Suhu minimum (°C)', jenis: 'desimal' }, { key: 'suhu_max', label: 'Suhu maksimum (°C)', jenis: 'desimal' },
      { key: 'wajib_log_suhu', label: 'Wajib log suhu harian', jenis: 'saklar' },
      { key: 'lokasi_kerja', label: 'Lokasi kerja (dipotong otomatis)', jenis: 'saklar', bantuan: 'Pemakaian otomatis tanpa alat diambil dari lokasi kerja. Gudang tidak pernah dipotong otomatis.' },
      { key: 'aktif', label: 'Aktif', jenis: 'saklar' },
    ],
    bawaan: { jenis: 'KULKAS', wajib_log_suhu: true, lokasi_kerja: false, aktif: true },
  },
  {
    nama: 'supplier', label: 'Supplier', url: '/inventory/master/supplier',
    kolom: [{ key: 'nama', label: 'Nama' }, { key: 'jenis', label: 'Jenis', lebar: 130 }, { key: 'kontak', label: 'Kontak', lebar: 180 },
      { key: 'no_hp', label: 'No. HP', lebar: 140 }, { key: 'aktif', label: 'Aktif', format: ya, lebar: LEBAR.yaTidak }],
    field: [
      { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true },
      { key: 'jenis', label: 'Jenis', jenis: 'pilih', wajib: true, opsi: pilihan([['DISTRIBUTOR', 'Distributor'], ['KSO', 'Vendor KSO'], ['FARMASI_RS', 'Farmasi RS'], ['GUDANG_RS', 'Gudang RS']]) },
      { key: 'kontak', label: 'Kontak', jenis: 'teks' }, { key: 'no_hp', label: 'No. HP', jenis: 'teks' }, { key: 'aktif', label: 'Aktif', jenis: 'saklar' },
    ],
    bawaan: { jenis: 'DISTRIBUTOR', aktif: true },
  },
  {
    nama: 'kategori', label: 'Kategori', url: '/inventory/master/kategori',
    kolom: [{ key: 'kode', label: 'Kode', lebar: 130 }, { key: 'nama', label: 'Nama' },
      { key: 'wajib_coa', label: 'Wajib COA saat diterima', format: ya, lebar: 130 }],
    field: [
      { key: 'kode', label: 'Kode', jenis: 'pilih', wajib: true, opsi: pilihan([['REAGEN', 'REAGEN'], ['KONTROL', 'KONTROL'], ['KALIBRATOR', 'KALIBRATOR'],
        ['BMHP', 'BMHP'], ['RAPID_TEST', 'RAPID_TEST'], ['KIMIA', 'KIMIA'], ['MEDIA', 'MEDIA'], ['LAINNYA', 'LAINNYA']]) },
      { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true }, { key: 'wajib_coa', label: 'Wajib COA saat diterima', jenis: 'saklar' },
    ],
    bawaan: { wajib_coa: false },
  },
])
const tab = ref('barang')
const aktif = computed(() => ENTITAS.value.find((e) => e.nama === tab.value)!)

// Lokasi sumber pemotongan per alat.
const lokasiPilih = ref<number | null>(null)
const alatLokasi = ref<number[]>([])
watch(lokasiPilih, async (id) => { alatLokasi.value = id ? await get<number[]>(`/inventory/master/lokasi/${id}/alat`) : [] })
async function simpanAlatLokasi() {
  try { await put(`/inventory/master/lokasi/${lokasiPilih.value}/alat`, alatLokasi.value); pesan.success('Alat untuk lokasi ini disimpan.') } catch (e) { pesan.error((e as Error).message) }
}

// Simulasi aturan: satu order berisi pemeriksaan ini memotong apa saja.
const simTes = ref<number[]>([])
const simHasil = ref<{ barang_id: number; kode: string; nama: string; satuan: string; qty: string; dasar: string; stok_kerja: string }[] | null>(null)
async function simulasi() {
  try { simHasil.value = await post('/inventory/aturan/simulasi', { test_ids: simTes.value }) } catch (e) { pesan.error((e as Error).message) }
}
const opsiTes = computed(() => tes.value.map((t) => ({ label: `${t.kode} ${t.nama}${t.is_panel ? ' (panel)' : ''}`, value: t.id })))
</script>

<template>
  <div>
    <nav class="sub-tab" aria-label="Pengaturan inventory">
      <button v-for="e in ENTITAS" :key="e.nama" type="button" :class="{ aktif: tab === e.nama }" @click="tab = e.nama">{{ e.label }}</button>
    </nav>
    <MasterTabel :key="aktif.nama" :entitas="aktif" />

    <section v-if="tab === 'aturan'" class="bagian">
      <h2>Uji aturan</h2>
      <p class="bantuan">Pilih pemeriksaan satu order, lihat barang yang akan terpotong. Stok tidak berubah.</p>
      <div class="baris-alat">
        <NSelect v-model:value="simTes" :options="opsiTes" multiple filterable placeholder="mis. DL dan GDS" style="max-width: 520px" />
        <NButton :disabled="!simTes.length" @click="simulasi">Hitung</NButton>
      </div>
      <p v-if="simHasil && !simHasil.length" class="kosong">Tidak ada aturan yang cocok.</p>
      <table v-else-if="simHasil" class="tabel sim">
        <thead><tr><th>Barang</th><th class="angka">Terpotong</th><th>Dasar</th><th class="angka">Stok di lokasi kerja</th></tr></thead>
        <tbody><tr v-for="s in simHasil" :key="s.barang_id"><td>{{ s.nama }} <span class="kode redup">{{ s.kode }}</span></td>
          <td class="angka">{{ jumlah(s.qty) }} {{ s.satuan }}</td><td>{{ s.dasar }}</td><td class="angka">{{ jumlah(s.stok_kerja) }} {{ s.satuan }}</td></tr></tbody>
      </table>
    </section>

    <section v-if="tab === 'lokasi'" class="bagian">
      <h2>Alat yang mengambil dari lokasi</h2>
      <p class="bantuan">Pemakaian otomatis dari hasil alat dipotong dari lokasi yang terhubung dengan alat itu (FEFO lintas lokasi).</p>
      <div class="baris-alat">
        <NSelect v-model:value="lokasiPilih" :options="acuan.opsiLokasi()" placeholder="Pilih lokasi" style="width: 240px" />
        <NSelect v-model:value="alatLokasi" :options="acuan.opsiAlat()" multiple :disabled="!lokasiPilih" placeholder="Alat" style="width: 420px" />
        <NButton :disabled="!lokasiPilih" @click="simpanAlatLokasi">Simpan</NButton>
      </div>
    </section>
  </div>
</template>

<style scoped>
.sub-tab { display: flex; gap: 0.3rem; flex-wrap: wrap; margin-bottom: 0.9rem; }
.sub-tab button { font: inherit; font-size: 0.92rem; background: none; border: 1px solid var(--rule); border-radius: 999px; padding: 0.25rem 0.8rem; cursor: pointer; color: var(--ink-2); }
.sub-tab button.aktif { background: var(--steel); border-color: var(--steel); color: #fff; font-weight: 700; }
.sim { max-width: 860px; }
</style>
