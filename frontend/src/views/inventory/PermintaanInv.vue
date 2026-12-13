<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NButton, NInput, NInputNumber, NModal, NSelect, useMessage } from 'naive-ui'
import { useRouter } from 'vue-router'
import { get, post, put } from '@/api/client'
import type { Permintaan, Saran } from '@/api/inventory'
import { NAMA_STATUS_PERMINTAAN } from '@/api/inventory'
import { jumlah, tanggalJam } from '@/lib/format'
import { useSesi } from '@/stores/sesi'
import { useAcuan } from './opsi'

const sesi = useSesi()
const pesan = useMessage()
const router = useRouter()
const acuan = useAcuan()
const kepala = computed(() => sesi.punyaPeran('ADMIN', 'KOORDINATOR'))
const gudang = computed(() => sesi.punyaPeran('ADMIN', 'KOORDINATOR', 'LOGISTIK'))

const daftar = ref<Permintaan[]>([])
const saran = ref<Saran[]>([])
const pilih = ref<Permintaan | null>(null)

async function muat() {
  daftar.value = await get<Permintaan[]>('/inventory/permintaan')
  if (pilih.value) pilih.value = daftar.value.find((p) => p.id === pilih.value!.id) ?? null
}
onMounted(async () => {
  await acuan.muat('barang', 'supplier')
  await muat()
  if (kepala.value) saran.value = await get<Saran[]>('/inventory/saran')
})

const nadaStatus = (s: string) => ({ DRAFT: 'netral', DIAJUKAN: 'info', DISETUJUI: 'waspada', DIKIRIM: 'waspada', DITERIMA: 'baik', DITOLAK: 'kritis' }[s] ?? 'netral')

// Form permintaan baru / ubah draf.
interface Baris { barang_id: number | null; qty_minta: number | null; alasan: string }
const form = ref<{ id?: number; tujuan_supplier_id: number | null; catatan: string; item: Baris[] } | null>(null)
function baru(dariSaran = false) {
  const item: Baris[] = dariSaran
    ? saran.value.map((s) => ({ barang_id: s.barang_id, qty_minta: Number(s.saran_beli), alasan: `Saran sistem: stok ${jumlah(s.tersedia)} ${s.satuan_pakai}` }))
    : [{ barang_id: null, qty_minta: null, alasan: '' }]
  form.value = { tujuan_supplier_id: dariSaran ? saran.value[0]?.supplier_id ?? null : null, catatan: '', item }
}
function ubah(p: Permintaan) {
  form.value = { id: p.id, tujuan_supplier_id: p.tujuan_supplier_id, catatan: p.catatan ?? '',
    item: p.item.map((i) => ({ barang_id: i.barang_id, qty_minta: Number(i.qty_minta), alasan: i.alasan ?? '' })) }
}
const satuanBeli = (id: number | null) => acuan.barang.value.find((b) => b.id === id)?.satuan_beli ?? ''
async function simpan() {
  const f = form.value
  if (!f) return
  const isi = { tujuan_supplier_id: f.tujuan_supplier_id, catatan: f.catatan.trim() || null,
    item: f.item.filter((i) => i.barang_id && i.qty_minta).map((i) => ({ ...i, alasan: i.alasan.trim() || null })) }
  try {
    const p = f.id ? await put<Permintaan>(`/inventory/permintaan/${f.id}`, isi) : await post<Permintaan>('/inventory/permintaan', isi)
    pesan.success(`Permintaan ${p.no_permintaan} disimpan sebagai draf.`)
    form.value = null
    await muat()
    pilih.value = daftar.value.find((x) => x.id === p.id) ?? null
  } catch (e) { pesan.error((e as Error).message) }
}

// Aksi alur.
const setuju = ref<Record<number, number | null>>({})
const alasanTolak = ref('')
function bukaDetail(p: Permintaan) {
  pilih.value = p
  setuju.value = Object.fromEntries(p.item.map((i) => [i.id, Number(i.qty_disetujui ?? i.qty_minta)]))
  alasanTolak.value = ''
}
async function aksi(nama: 'ajukan' | 'setujui' | 'tolak' | 'kirim') {
  if (!pilih.value) return
  const body = nama === 'setujui' ? { qty_disetujui: setuju.value } : nama === 'tolak' ? { alasan: alasanTolak.value } : {}
  try {
    const p = await post<Permintaan>(`/inventory/permintaan/${pilih.value.id}/${nama}`, body)
    pesan.success(`Permintaan ${p.no_permintaan}: ${NAMA_STATUS_PERMINTAAN[p.status]?.toLowerCase()}.`)
    await muat()
    bukaDetail(daftar.value.find((x) => x.id === p.id) ?? p)
  } catch (e) { pesan.error((e as Error).message) }
}
const terima = (p: Permintaan) => router.replace({ name: 'inventory', params: { halaman: 'penerimaan' }, query: { permintaan: p.id } })
</script>

<template>
  <div>
    <section v-if="kepala && saran.length" class="saran">
      <div class="baris-alat">
        <h2>Saran pemesanan ({{ saran.length }} barang)</h2>
        <NButton class="dorong" size="small" @click="baru(true)">Buat permintaan dari saran</NButton>
      </div>
      <p class="bantuan">Rata-rata pemakaian 90 hari × (lead time + 14 hari cadangan) dikurangi stok tersedia, minimal sampai stok minimum.</p>
      <table class="tabel">
        <thead><tr><th>Barang</th><th class="angka">Pakai/hari</th><th class="angka">Tersedia</th><th class="angka">Minimum</th><th class="angka">Saran beli</th></tr></thead>
        <tbody>
          <tr v-for="s in saran" :key="s.barang_id">
            <td>{{ s.nama }} <span class="kode redup">{{ s.kode }}</span></td>
            <td class="angka">{{ jumlah(s.pakai_per_hari) }} {{ s.satuan_pakai }}</td>
            <td class="angka">{{ jumlah(s.tersedia) }} {{ s.satuan_pakai }}</td>
            <td class="angka">{{ jumlah(s.stok_minimum) }}</td>
            <td class="angka"><strong>{{ jumlah(s.saran_beli) }} {{ s.satuan_beli }}</strong></td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="bagian">
      <div class="baris-alat">
        <h2>Daftar permintaan</h2>
        <NButton v-if="kepala" class="dorong" type="primary" size="small" @click="baru()">Permintaan baru</NButton>
      </div>
      <p v-if="!daftar.length" class="kosong">Belum ada permintaan.</p>
      <table v-else class="tabel">
        <thead><tr><th>Nomor</th><th>Tujuan</th><th>Dibuat</th><th class="angka">Barang</th><th>Status</th><th /></tr></thead>
        <tbody>
          <tr v-for="p in daftar" :key="p.id" :class="{ dipilih: pilih?.id === p.id }">
            <td class="kode">{{ p.no_permintaan }}</td><td>{{ p.tujuan }}</td><td>{{ tanggalJam(p.created_at) }} · {{ p.dibuat_oleh }}</td>
            <td class="angka">{{ p.item.length }}</td>
            <td><span class="status" :class="nadaStatus(p.status)">{{ NAMA_STATUS_PERMINTAAN[p.status] ?? p.status }}</span></td>
            <td class="aksi"><NButton size="tiny" quaternary @click="bukaDetail(p)">Buka</NButton></td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-if="pilih" class="bagian detail">
      <div class="baris-alat">
        <h2>{{ pilih.no_permintaan }} ke {{ pilih.tujuan }}</h2>
        <span class="status" :class="nadaStatus(pilih.status)">{{ NAMA_STATUS_PERMINTAAN[pilih.status] }}</span>
      </div>
      <p class="bantuan jejak">
        Dibuat {{ tanggalJam(pilih.created_at) }} oleh {{ pilih.dibuat_oleh }}<template v-if="pilih.diajukan_at">, diajukan {{ tanggalJam(pilih.diajukan_at) }}</template><template
          v-if="pilih.approved_at">, {{ pilih.status === 'DITOLAK' ? 'ditolak' : 'disetujui' }} {{ tanggalJam(pilih.approved_at) }} oleh {{ pilih.approved_by }}</template><template
          v-if="pilih.dikirim_at">, dikirim {{ tanggalJam(pilih.dikirim_at) }} oleh {{ pilih.dikirim_oleh }}</template>.
        <template v-if="pilih.alasan_tolak"> Alasan ditolak: {{ pilih.alasan_tolak }}.</template>
        <template v-if="pilih.catatan"> Catatan: {{ pilih.catatan }}</template>
      </p>
      <table class="tabel">
        <thead><tr><th>Barang</th><th class="angka">Diminta</th><th class="angka">Disetujui</th><th>Alasan</th></tr></thead>
        <tbody>
          <tr v-for="i in pilih.item" :key="i.id">
            <td>{{ i.barang }}</td><td class="angka">{{ jumlah(i.qty_minta) }} {{ i.satuan_beli }}</td>
            <td class="angka">
              <NInputNumber v-if="kepala && pilih.status === 'DIAJUKAN'" v-model:value="setuju[i.id]" :min="0" size="small" :show-button="false" style="width: 110px" />
              <template v-else>{{ i.qty_disetujui !== null ? `${jumlah(i.qty_disetujui)} ${i.satuan_beli}` : '–' }}</template>
            </td>
            <td>{{ i.alasan }}</td>
          </tr>
        </tbody>
      </table>
      <div class="tombol-kanan">
        <template v-if="kepala && pilih.status === 'DRAFT'">
          <NButton @click="ubah(pilih)">Ubah</NButton>
          <NButton type="primary" @click="aksi('ajukan')">Ajukan</NButton>
        </template>
        <template v-if="kepala && ['DIAJUKAN', 'DISETUJUI'].includes(pilih.status)">
          <NInput v-model:value="alasanTolak" placeholder="Alasan bila ditolak" style="max-width: 280px" />
          <NButton type="error" ghost :disabled="alasanTolak.trim().length < 3" @click="aksi('tolak')">Tolak</NButton>
        </template>
        <NButton v-if="kepala && pilih.status === 'DIAJUKAN'" type="primary" @click="aksi('setujui')">Setujui</NButton>
        <NButton v-if="gudang && pilih.status === 'DISETUJUI'" type="primary" @click="aksi('kirim')">Tandai sudah dipesan/dikirim</NButton>
        <NButton v-if="gudang && ['DISETUJUI', 'DIKIRIM'].includes(pilih.status)" @click="terima(pilih)">Catat penerimaan barang</NButton>
      </div>
    </section>

    <NModal class="inv" :show="!!form" preset="card" style="width: min(900px, 96vw)" :title="form?.id ? 'Ubah permintaan' : 'Permintaan baru'"
      :mask-closable="false" @update:show="(v: boolean) => { if (!v) form = null }">
      <template v-if="form">
        <div class="kisi-form">
          <label><span>Tujuan</span><NSelect v-model:value="form.tujuan_supplier_id" :options="acuan.opsiSupplier()" placeholder="Vendor, distributor, atau farmasi RS" /></label>
          <label><span>Catatan (opsional)</span><NInput v-model:value="form.catatan" /></label>
        </div>
        <table class="tabel form-item">
          <thead><tr><th>Barang</th><th>Jumlah (satuan beli)</th><th>Alasan</th><th /></tr></thead>
          <tbody>
            <tr v-for="(i, n) in form.item" :key="n">
              <td><NSelect v-model:value="i.barang_id" :options="acuan.opsiBarang()" filterable placeholder="Pilih barang" /></td>
              <td><div class="qty"><NInputNumber v-model:value="i.qty_minta" :min="0" :show-button="false" /><span>{{ satuanBeli(i.barang_id) }}</span></div></td>
              <td><NInput v-model:value="i.alasan" /></td>
              <td><NButton size="small" quaternary :disabled="form.item.length === 1" @click="form.item.splice(n, 1)">Hapus</NButton></td>
            </tr>
          </tbody>
        </table>
        <NButton size="small" @click="form.item.push({ barang_id: null, qty_minta: null, alasan: '' })">Tambah baris</NButton>
        <div class="tombol-kanan">
          <NButton @click="form = null">Batal</NButton>
          <NButton type="primary" :disabled="!form.tujuan_supplier_id || !form.item.some((i) => i.barang_id && i.qty_minta)" @click="simpan">Simpan draf</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.baris-alat h2 { margin: 0; }
.aksi { text-align: right; }
tr.dipilih td { background: var(--steel-bg); }
.jejak { margin: 0 0 0.8rem; }
.form-item { margin: 1rem 0 0.6rem; }
.qty { display: flex; align-items: center; gap: 0.4rem; }
.qty span { color: var(--ink-3); white-space: nowrap; }
</style>
