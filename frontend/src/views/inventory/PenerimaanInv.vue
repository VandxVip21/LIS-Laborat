<script setup lang="ts">
import IsianTanggal from '@/components/IsianTanggal.vue'
import { onMounted, ref } from 'vue'
import { NButton, NCheckbox, NInput, NInputNumber, NModal, NSelect, useDialog, useMessage } from 'naive-ui'
import { useRoute, useRouter } from 'vue-router'
import { get, post, put } from '@/api/client'
import type { Penerimaan, Permintaan } from '@/api/inventory'
import { jumlah, rupiah, tanggal } from '@/lib/format'
import { hariIni, useAcuan } from './opsi'

const pesan = useMessage()
const dialog = useDialog()
const route = useRoute()
const router = useRouter()
const acuan = useAcuan()
const daftar = ref<Penerimaan[]>([])
const pilih = ref<Penerimaan | null>(null)

async function muat() { daftar.value = await get<Penerimaan[]>('/inventory/penerimaan') }
onMounted(async () => {
  await acuan.muat('barang', 'supplier', 'lokasi', 'kategori')
  await muat()
  const pm = Number(route.query.permintaan)
  if (pm) {
    await dariPermintaan(pm)
    router.replace({ query: {} })
  }
})

interface Baris { barang_id: number | null; no_lot: string; tgl_expired: string; qty_beli: number | null; harga_satuan_beli: number | null
  kondisi_ok: boolean; coa_ada: boolean; lokasi_id: number | null; hasil_cek: string; alasan: string }
const barisKosong = (): Baris => ({ barang_id: null, no_lot: '', tgl_expired: '', qty_beli: null, harga_satuan_beli: null, kondisi_ok: true,
  coa_ada: false, lokasi_id: acuan.lokasi.value.find((l) => l.jenis === 'GUDANG')?.id ?? null, hasil_cek: 'DITERIMA', alasan: '' })
const form = ref<{ id?: number; supplier_id: number | null; permintaan_id: number | null; no_surat_jalan: string; no_faktur: string
  tgl_terima: string; suhu_saat_terima: number | null; catatan: string; item: Baris[] } | null>(null)

function baru() {
  form.value = { supplier_id: null, permintaan_id: null, no_surat_jalan: '', no_faktur: '', tgl_terima: hariIni(), suhu_saat_terima: null,
    catatan: '', item: [barisKosong()] }
}
async function dariPermintaan(id: number) {
  const p = await get<Permintaan>(`/inventory/permintaan/${id}`)
  baru()
  form.value!.supplier_id = p.tujuan_supplier_id
  form.value!.permintaan_id = p.id
  form.value!.catatan = `Permintaan ${p.no_permintaan}`
  form.value!.item = p.item.map((i) => ({ ...barisKosong(), barang_id: i.barang_id, qty_beli: Number(i.qty_disetujui ?? i.qty_minta),
    harga_satuan_beli: Number(acuan.barang.value.find((b) => b.id === i.barang_id)?.harga_terakhir ?? 0) || null }))
}
function ubah(p: Penerimaan) {
  form.value = { id: p.id, supplier_id: p.supplier_id, permintaan_id: p.permintaan_id, no_surat_jalan: p.no_surat_jalan ?? '',
    no_faktur: p.no_faktur ?? '', tgl_terima: p.tgl_terima, suhu_saat_terima: p.suhu_saat_terima !== null ? Number(p.suhu_saat_terima) : null,
    catatan: p.catatan ?? '', item: p.item.map((i) => ({ barang_id: i.barang_id, no_lot: i.no_lot === '-' ? '' : i.no_lot, tgl_expired: i.tgl_expired ?? '',
      qty_beli: Number(i.qty_beli), harga_satuan_beli: i.harga_satuan_beli !== null ? Number(i.harga_satuan_beli) : null, kondisi_ok: i.kondisi_ok,
      coa_ada: i.coa_ada, lokasi_id: i.lokasi_id, hasil_cek: i.hasil_cek, alasan: i.alasan ?? '' })) }
}

const barang = (id: number | null) => acuan.barang.value.find((b) => b.id === id)
const wajibCoa = (id: number | null) => !!acuan.kategori.value.find((k) => k.id === barang(id)?.kategori_id)?.wajib_coa
const RENTANG: Record<string, [number, number]> = { DINGIN: [2, 8], BEKU: [-90, -15] }
/** Cek yang sama dengan server (lis/services/inventory/pengadaan.py), ditampilkan sebelum disimpan. */
function masalah(b: Baris): string[] {
  const br = barang(b.barang_id)
  if (!br || !form.value) return []
  const m: string[] = []
  if (br.perlu_lot && (!b.no_lot.trim() || !b.tgl_expired)) m.push('lot dan ED wajib')
  if (!b.kondisi_ok) m.push('kondisi tidak baik')
  if (wajibCoa(b.barang_id) && !b.coa_ada) m.push('COA tidak ada')
  const r = RENTANG[br.suhu_simpan]
  const t = form.value.suhu_saat_terima
  if (r) {
    if (t === null) m.push('suhu saat terima belum diisi')
    else if (t < r[0] || t > r[1]) m.push(`suhu ${t} °C di luar ${r[0]} s.d. ${r[1]} °C`)
  }
  return m
}
const OPSI_CEK = [{ value: 'DITERIMA', label: 'Diterima' }, { value: 'KARANTINA', label: 'Karantina' }, { value: 'DITOLAK', label: 'Ditolak' }]

async function simpan() {
  const f = form.value
  if (!f) return
  const isi = { supplier_id: f.supplier_id, permintaan_id: f.permintaan_id, no_surat_jalan: f.no_surat_jalan.trim() || null,
    no_faktur: f.no_faktur.trim() || null, tgl_terima: f.tgl_terima, suhu_saat_terima: f.suhu_saat_terima, catatan: f.catatan.trim() || null,
    item: f.item.filter((i) => i.barang_id && i.qty_beli).map((i) => ({ ...i, no_lot: i.no_lot.trim() || null, tgl_expired: i.tgl_expired || null,
      alasan: i.alasan.trim() || null })) }
  try {
    const p = f.id ? await put<Penerimaan>(`/inventory/penerimaan/${f.id}`, isi) : await post<Penerimaan>('/inventory/penerimaan', isi)
    const karantina = p.item.filter((i) => i.hasil_cek === 'KARANTINA').length
    pesan.success(`${p.no_penerimaan} disimpan.${karantina ? ` ${karantina} baris masuk karantina.` : ''}`)
    form.value = null
    await muat()
    pilih.value = p
  } catch (e) { pesan.error((e as Error).message) }
}

function selesaikan(p: Penerimaan) {
  dialog.info({
    title: 'Bukukan penerimaan',
    content: `${p.item.length} baris akan masuk stok (yang ditolak tidak). Setelah dibukukan, penerimaan tidak bisa diubah.`,
    positiveText: 'Bukukan', negativeText: 'Batal',
    onPositiveClick: async () => {
      try {
        pilih.value = await post<Penerimaan>(`/inventory/penerimaan/${p.id}/selesai`)
        pesan.success('Stok bertambah. Cetak label batch dan tempel di kemasan.')
        muat()
      } catch (e) { pesan.error((e as Error).message) }
    },
  })
}
const cetakLabel = (kode: string) => window.open(`/cetak/inventory/label/${encodeURIComponent(kode)}`, '_blank', 'noopener')
const nadaCek = (s: string) => ({ DITERIMA: 'baik', KARANTINA: 'waspada', DITOLAK: 'kritis' }[s] ?? 'netral')
</script>

<template>
  <div>
    <div class="baris-alat">
      <h2>Penerimaan barang</h2>
      <NButton class="dorong" type="primary" size="small" @click="baru">Penerimaan baru</NButton>
    </div>
    <p class="bantuan atas">Barang yang gagal cek (kondisi, COA, suhu rantai dingin) otomatis masuk karantina dan tidak terpakai sampai dilepas koordinator.</p>
    <p v-if="!daftar.length" class="kosong">Belum ada penerimaan.</p>
    <table v-else class="tabel">
      <thead><tr><th>Nomor</th><th>Tanggal</th><th>Dari</th><th>Faktur / surat jalan</th><th class="angka">Baris</th><th>Status</th><th /></tr></thead>
      <tbody>
        <tr v-for="p in daftar" :key="p.id" :class="{ dipilih: pilih?.id === p.id }">
          <td class="kode">{{ p.no_penerimaan }}</td><td>{{ tanggal(p.tgl_terima) }}</td><td>{{ p.supplier }}</td>
          <td>{{ [p.no_faktur, p.no_surat_jalan].filter(Boolean).join(' / ') || '–' }}</td><td class="angka">{{ p.item.length }}</td>
          <td><span class="status" :class="p.status === 'SELESAI' ? 'baik' : 'netral'">{{ p.status === 'SELESAI' ? 'Dibukukan' : 'Draf' }}</span></td>
          <td class="aksi"><NButton size="tiny" quaternary @click="pilih = p">Buka</NButton></td>
        </tr>
      </tbody>
    </table>

    <section v-if="pilih" class="bagian">
      <div class="baris-alat">
        <h2>{{ pilih.no_penerimaan }} dari {{ pilih.supplier }}</h2>
        <span class="redup">{{ tanggal(pilih.tgl_terima) }}, diterima {{ pilih.diterima_oleh }}<template v-if="pilih.suhu_saat_terima !== null">, suhu {{ jumlah(pilih.suhu_saat_terima) }} °C</template><template v-if="pilih.no_permintaan">, untuk {{ pilih.no_permintaan }}</template></span>
      </div>
      <table class="tabel">
        <thead><tr><th>Barang</th><th>Lot</th><th>ED</th><th class="angka">Jumlah</th><th class="angka">Harga/satuan beli</th><th>Lokasi</th><th>Hasil cek</th><th>Batch</th></tr></thead>
        <tbody>
          <tr v-for="i in pilih.item" :key="i.id">
            <td>{{ i.barang }}</td><td class="kode">{{ i.no_lot }}</td><td>{{ tanggal(i.tgl_expired) }}</td>
            <td class="angka">{{ jumlah(i.qty_beli) }} {{ i.satuan_beli }}<div class="redup">= {{ jumlah(i.qty_pakai) }} {{ i.satuan_pakai }}</div></td>
            <td class="angka">{{ i.harga_satuan_beli !== null ? rupiah(i.harga_satuan_beli) : '–' }}</td><td>{{ i.lokasi }}</td>
            <td><span class="status" :class="nadaCek(i.hasil_cek)">{{ i.hasil_cek === 'DITERIMA' ? 'Diterima' : i.hasil_cek === 'KARANTINA' ? 'Karantina' : 'Ditolak' }}</span>
              <div v-if="i.alasan" class="bantuan">{{ i.alasan }}</div></td>
            <td><NButton v-if="i.batch_kode" size="tiny" quaternary @click="cetakLabel(i.batch_kode)">Label {{ i.batch_kode }}</NButton></td>
          </tr>
        </tbody>
      </table>
      <div v-if="pilih.status === 'DRAFT'" class="tombol-kanan">
        <NButton @click="ubah(pilih)">Ubah</NButton>
        <NButton type="primary" @click="selesaikan(pilih)">Bukukan ke stok</NButton>
      </div>
    </section>

    <NModal class="inv" :show="!!form" preset="card" style="width: min(1280px, 98vw)" :title="form?.id ? 'Ubah penerimaan' : 'Penerimaan baru'"
      :mask-closable="false" @update:show="(v: boolean) => { if (!v) form = null }">
      <template v-if="form">
        <div class="kisi-form">
          <label><span>Dari</span><NSelect v-model:value="form.supplier_id" :options="acuan.opsiSupplier()" placeholder="Supplier" /></label>
          <label><span>Tanggal terima</span><IsianTanggal v-model="form.tgl_terima" :maks="hariIni()" /></label>
          <label><span>Suhu saat terima (°C)</span><NInputNumber v-model:value="form.suhu_saat_terima" :precision="1" :show-button="false" clearable placeholder="Wajib untuk barang dingin/beku" /></label>
          <label><span>No. faktur</span><NInput v-model:value="form.no_faktur" /></label>
          <label><span>No. surat jalan</span><NInput v-model:value="form.no_surat_jalan" /></label>
          <label><span>Catatan</span><NInput v-model:value="form.catatan" /></label>
        </div>
        <table class="tabel form-item">
          <thead><tr><th>Barang</th><th>Lot</th><th>ED</th><th>Jumlah</th><th>Harga/satuan beli</th><th>Kondisi baik</th><th>COA</th><th>Lokasi simpan</th><th>Hasil cek</th><th /></tr></thead>
          <tbody>
            <template v-for="(i, n) in form.item" :key="n">
              <tr>
                <td class="lebar-barang"><NSelect v-model:value="i.barang_id" :options="acuan.opsiBarang()" filterable size="small" /></td>
                <td><NInput v-model:value="i.no_lot" size="small" style="width: 110px" /></td>
                <td><IsianTanggal v-model="i.tgl_expired" kecil clearable /></td>
                <td><div class="qty"><NInputNumber v-model:value="i.qty_beli" :min="0" :show-button="false" size="small" style="width: 80px" /><span>{{ barang(i.barang_id)?.satuan_beli }}</span></div></td>
                <td><NInputNumber v-model:value="i.harga_satuan_beli" :min="0" :show-button="false" size="small" style="width: 120px" /></td>
                <td><NCheckbox v-model:checked="i.kondisi_ok" /></td>
                <td><NCheckbox v-model:checked="i.coa_ada" /><span v-if="wajibCoa(i.barang_id)" class="redup wajib">wajib</span></td>
                <td><NSelect v-model:value="i.lokasi_id" :options="acuan.opsiLokasi()" size="small" style="width: 170px" /></td>
                <td><NSelect v-model:value="i.hasil_cek" :options="OPSI_CEK" size="small" style="width: 120px" /></td>
                <td><NButton size="tiny" quaternary :disabled="form.item.length === 1" @click="form.item.splice(n, 1)">Hapus</NButton></td>
              </tr>
              <tr v-if="masalah(i).length || i.hasil_cek !== 'DITERIMA'" class="sub">
                <td colspan="10">
                  <span v-if="masalah(i).length" class="status waspada">Akan dikarantina: {{ masalah(i).join('; ') }}</span>
                  <NInput v-model:value="i.alasan" size="small" placeholder="Alasan karantina/penolakan (tambahan)" class="alasan" />
                </td>
              </tr>
            </template>
          </tbody>
        </table>
        <NButton size="small" @click="form.item.push(barisKosong())">Tambah baris</NButton>
        <div class="tombol-kanan">
          <NButton @click="form = null">Batal</NButton>
          <NButton type="primary" :disabled="!form.supplier_id || !form.item.some((i) => i.barang_id && i.qty_beli && i.lokasi_id)" @click="simpan">Simpan draf</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.baris-alat h2 { margin: 0; }
.atas { margin: -0.4rem 0 0.8rem; }
.aksi { text-align: right; }
tr.dipilih td { background: var(--steel-bg); }
.form-item { margin: 1rem 0 0.6rem; }
.form-item td { vertical-align: middle; padding: 0.35rem 0.4rem; }
.lebar-barang { min-width: 230px; }
.qty { display: flex; align-items: center; gap: 0.3rem; }
.qty span { color: var(--ink-3); font-size: 0.86rem; }
.tgl { font: inherit; padding: 0.3rem 0.4rem; border: 1px solid var(--rule); border-radius: 4px; width: 100%; box-sizing: border-box; }
.tgl.kecil { font-size: 0.88rem; width: 140px; }
.wajib { font-size: 0.78rem; margin-left: 0.3rem; }
tr.sub td { background: var(--page); border-bottom: 1px solid var(--rule); }
tr.sub td > * { margin-right: 0.6rem; }
.alasan { max-width: 380px; display: inline-flex; }
</style>
