<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NButton, NInput, NModal, NRadioButton, NRadioGroup, NSelect, NSwitch, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { Batch, Mutasi, RingkasBarang, Tertunda } from '@/api/inventory'
import { NAMA_JENIS_MUTASI, NAMA_STATUS_BATCH } from '@/api/inventory'
import { jumlah, tanggal, tanggalJam } from '@/lib/format'
import { useSesi } from '@/stores/sesi'
import { nadaEd, useAcuan } from './opsi'

const sesi = useSesi()
const pesan = useMessage()
const acuan = useAcuan()
const kepala = computed(() => sesi.punyaPeran('ADMIN', 'KOORDINATOR'))

const tampil = ref<'batch' | 'barang'>('batch')
const cari = ref('')
const lokasiId = ref<number | null>(null)
const status = ref<string | null>(null)
const semua = ref(false)
const batch = ref<Batch[]>([])
const barang = ref<RingkasBarang[]>([])
const tertunda = ref<Tertunda[]>([])
const memuat = ref(false)

async function muat() {
  memuat.value = true
  try {
    const q = new URLSearchParams()
    if (cari.value.trim()) q.set('q', cari.value.trim())
    if (lokasiId.value) q.set('lokasi_id', String(lokasiId.value))
    if (status.value) q.set('status', status.value)
    if (semua.value) q.set('semua', 'true')
    const r = await get<{ batch: Batch[]; barang: RingkasBarang[] }>(`/inventory/stok?${q}`)
    batch.value = r.batch
    barang.value = r.barang
    tertunda.value = await get<Tertunda[]>('/inventory/tertunda')
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    memuat.value = false
  }
}
let tunda: ReturnType<typeof setTimeout>
watch(cari, () => { clearTimeout(tunda); tunda = setTimeout(muat, 300) })
watch([lokasiId, status, semua], muat)
onMounted(() => { acuan.muat('lokasi'); muat() })

const opsiStatus = Object.entries(NAMA_STATUS_BATCH).map(([value, label]) => ({ value, label }))
const nadaStatus = (s: string) => ({ TERSEDIA: 'baik', KARANTINA: 'waspada', KADALUARSA: 'kritis', HABIS: 'netral', DIMUSNAHKAN: 'netral' }[s] ?? 'netral')

// Kartu stok satu batch.
const kartu = ref<{ batch: Batch; mutasi: Mutasi[] } | null>(null)
async function bukaKartu(b: Batch) {
  try { kartu.value = { batch: b, mutasi: await get<Mutasi[]>(`/inventory/mutasi?batch_id=${b.id}&batas=500`) } } catch (e) { pesan.error((e as Error).message) }
}

// Lepas karantina (koordinator).
const lepas = ref<{ batch: Batch; alasan: string } | null>(null)
async function simpanLepas() {
  if (!lepas.value) return
  try {
    await post(`/inventory/batch/${lepas.value.batch.id}/lepas-karantina`, { alasan: lepas.value.alasan })
    pesan.success(`Batch ${lepas.value.batch.kode} dilepas dari karantina.`)
    lepas.value = null
    muat()
  } catch (e) { pesan.error((e as Error).message) }
}

const cetakLabel = (b: Batch) => window.open(`/cetak/inventory/label/${encodeURIComponent(b.kode)}`, '_blank', 'noopener')
const minimum = (b: RingkasBarang) => Number(b.minimum) > 0 && Number(b.tersedia) < Number(b.minimum)
</script>

<template>
  <div>
    <div class="baris-alat">
      <NRadioGroup v-model:value="tampil" size="small">
        <NRadioButton value="batch">Per batch</NRadioButton>
        <NRadioButton value="barang">Per barang</NRadioButton>
      </NRadioGroup>
      <template v-if="tampil === 'batch'">
        <NInput v-model:value="cari" placeholder="Cari barang, lot, atau scan kode batch" clearable style="width: 300px" />
        <NSelect v-model:value="lokasiId" :options="acuan.opsiLokasi()" placeholder="Semua lokasi" clearable style="width: 210px" />
        <NSelect v-model:value="status" :options="opsiStatus" placeholder="Semua status" clearable style="width: 170px" />
        <label class="saklar"><NSwitch v-model:value="semua" size="small" /> Tampilkan batch kosong</label>
      </template>
    </div>

    <template v-if="tampil === 'batch'">
      <p v-if="!batch.length && !memuat" class="kosong">Tidak ada batch yang cocok.</p>
      <table v-else class="tabel">
        <thead>
          <tr><th>Kode</th><th>Barang</th><th>Lot</th><th>ED</th><th>Lokasi</th><th class="angka">Sisa</th><th>Status</th><th /></tr>
        </thead>
        <tbody>
          <tr v-for="b in batch" :key="b.id" :class="{ redup: Number(b.qty) <= 0 }">
            <td class="kode">{{ b.kode }}</td>
            <td>{{ b.barang }}<span v-if="b.is_kso" class="status info kso">KSO</span>
              <div v-if="b.vial_aktif?.length" class="bantuan">Vial terbuka, pakai sampai {{ b.vial_aktif.map((v) => tanggal(v.tgl_kadaluarsa_buka)).join(', ') }}</div>
            </td>
            <td class="kode">{{ b.no_lot }}</td>
            <td><span v-if="b.tgl_expired" class="status" :class="nadaEd(b.sisa_hari)">{{ tanggal(b.tgl_expired) }}</span><span v-else class="redup">tanpa ED</span></td>
            <td>{{ b.lokasi }}</td>
            <td class="angka">{{ jumlah(b.qty) }} {{ b.satuan }}</td>
            <td><span class="status" :class="nadaStatus(b.status)">{{ NAMA_STATUS_BATCH[b.status] ?? b.status }}</span></td>
            <td class="aksi">
              <NButton size="tiny" quaternary @click="bukaKartu(b)">Kartu stok</NButton>
              <NButton size="tiny" quaternary @click="cetakLabel(b)">Label</NButton>
              <NButton v-if="kepala && b.status === 'KARANTINA'" size="tiny" type="warning" ghost @click="lepas = { batch: b, alasan: '' }">Lepas karantina</NButton>
            </td>
          </tr>
        </tbody>
      </table>
    </template>

    <table v-else class="tabel">
      <thead><tr><th>Barang</th><th class="angka">Tersedia (belum ED)</th><th class="angka">Stok minimum</th><th /></tr></thead>
      <tbody>
        <tr v-for="b in barang" :key="b.barang_id">
          <td>{{ b.nama }} <span class="kode redup">{{ b.kode }}</span></td>
          <td class="angka">{{ jumlah(b.tersedia) }} {{ b.satuan }}</td>
          <td class="angka">{{ Number(b.minimum) ? jumlah(b.minimum) : '–' }}</td>
          <td><span v-if="minimum(b)" class="status waspada">Di bawah minimum</span></td>
        </tr>
      </tbody>
    </table>

    <section class="bagian">
      <h2>Pemakaian tertunda ({{ tertunda.length }})</h2>
      <p class="bantuan">Pemakaian otomatis yang tidak bisa dipotong karena stok sistem kosong. Hasil pasien tetap tersimpan.
        Selesai otomatis saat barang diterima, atau ditutup saat opname disetujui.</p>
      <p v-if="!tertunda.length" class="kosong">Tidak ada.</p>
      <table v-else class="tabel">
        <thead><tr><th>Waktu</th><th>Barang</th><th class="angka">Kurang</th><th>Jenis</th><th>Keterangan</th></tr></thead>
        <tbody>
          <tr v-for="t in tertunda" :key="t.id">
            <td>{{ tanggalJam(t.created_at) }}</td><td>{{ t.barang }}</td><td class="angka">{{ jumlah(t.qty) }} {{ t.satuan }}</td>
            <td>{{ NAMA_JENIS_MUTASI[t.jenis] ?? t.jenis }}</td><td>{{ t.catatan_selesai ?? t.alasan }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <NModal class="inv" :show="!!kartu" preset="card" style="width: min(980px, 96vw)" :title="kartu ? `Kartu stok ${kartu.batch.kode}` : ''"
      @update:show="(v: boolean) => { if (!v) kartu = null }">
      <template v-if="kartu">
        <p class="ket-kartu">{{ kartu.batch.barang }}, lot <span class="kode">{{ kartu.batch.no_lot }}</span>, {{ kartu.batch.lokasi }}.
          Kartu stok hanya bisa ditambah; koreksi dicatat sebagai penyesuaian opname.</p>
        <table class="tabel">
          <thead><tr><th>Waktu</th><th>Jenis</th><th class="angka">Jumlah</th><th class="angka">Saldo</th><th>Petugas</th><th>Keterangan</th></tr></thead>
          <tbody>
            <tr v-for="m in kartu.mutasi" :key="m.id">
              <td>{{ tanggalJam(m.waktu) }}</td><td>{{ NAMA_JENIS_MUTASI[m.jenis] ?? m.jenis }}</td>
              <td class="angka" :class="Number(m.qty) < 0 ? 'keluar' : 'masuk'">{{ Number(m.qty) > 0 ? '+' : '' }}{{ jumlah(m.qty) }}</td>
              <td class="angka">{{ jumlah(m.saldo) }}</td><td>{{ m.petugas }}</td>
              <td>{{ m.alasan }}<span v-if="m.ref_tabel" class="redup"> ({{ m.ref_tabel }} #{{ m.ref_id }})</span></td>
            </tr>
          </tbody>
        </table>
      </template>
    </NModal>

    <NModal class="inv" :show="!!lepas" preset="card" style="width: 520px" title="Lepas karantina" @update:show="(v: boolean) => { if (!v) lepas = null }">
      <template v-if="lepas">
        <p>Batch <span class="kode">{{ lepas.batch.kode }}</span> ({{ lepas.batch.barang }}, lot {{ lepas.batch.no_lot }}) akan bisa dipakai lagi.</p>
        <NInput v-model:value="lepas.alasan" type="textarea" placeholder="Dasar keputusan, mis. COA sudah diterima dari distributor" :autosize="{ minRows: 2 }" />
        <div class="tombol-kanan">
          <NButton @click="lepas = null">Batal</NButton>
          <NButton type="primary" :disabled="lepas.alasan.trim().length < 3" @click="simpanLepas">Lepas karantina</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.saklar { display: flex; align-items: center; gap: 0.4rem; color: var(--ink-2); font-size: 0.9rem; }
.kso { margin-left: 0.4rem; }
.aksi { white-space: nowrap; text-align: right; }
.ket-kartu { margin: 0 0 0.8rem; color: var(--ink-2); }
.keluar { color: var(--critical); }
.masuk { color: var(--good); }
</style>
