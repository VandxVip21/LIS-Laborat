<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NInput, NModal, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { OrderDetail } from '@/api/tipe'
import { jam, NAMA_STATUS_SPESIMEN, rupiah, tanggal, tanggalJam } from '@/lib/format'
import { useSesi } from '@/stores/sesi'
import JejakStatus from '@/components/JejakStatus.vue'

const props = defineProps<{ id: string }>()
const router = useRouter()
const pesan = useMessage()
const sesi = useSesi()
const o = ref<OrderDetail | null>(null)
const galat = ref('')
const batal = ref<{ jenis: 'order' | 'item'; id: number; label: string } | null>(null)
const alasan = ref('')

async function muat() {
  try { o.value = await get<OrderDetail>(`/order/${props.id}`) } catch (e) { galat.value = (e as Error).message }
}
onMounted(muat)

const bisaBatal = computed(() => sesi.punyaPeran('ADMIN', 'SAMPLING') && o.value && ['ORDER', 'SAMPLING', 'DITERIMA', 'PROSES'].includes(o.value.status))
const bisaLabel = computed(() => sesi.punyaPeran('ADMIN', 'SAMPLING', 'ANALIS') && o.value?.status !== 'BATAL')
const bisaHasil = computed(() => sesi.punyaPeran('ADMIN', 'ANALIS', 'DOKTER_PK') && o.value?.status !== 'BATAL')
const pesanEkspor = useMessage()
async function eksporPasien() {
  if (!o.value) return
  try {
    const d = await get<unknown>(`/pasien/${o.value.pasien.id}/ekspor`)
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `data-pasien-${o.value.pasien.no_rm}.json` })
    a.click()
    URL.revokeObjectURL(url)
  } catch (e) {
    pesanEkspor.error((e as Error).message)
  }
}
const bisaCetak = computed(() => o.value && ['PROSES', 'VERIFIKASI', 'SELESAI'].includes(o.value.status)
  && (sesi.pengguna?.peran !== 'KASIR' || !!o.value.lunas_at))  // kasir menyerahkan hasil hanya setelah lunas
const kasir = computed(() => sesi.punyaPeran('ADMIN', 'KASIR'))
const batalBayar = ref(false)
const alasanBayar = ref('')

async function tandaiLunas() {
  try {
    o.value = await post<OrderDetail>(`/order/${props.id}/lunas`)
    pesan.success(`Order ${o.value.no_lab} ditandai lunas.`)
  } catch (e) { pesan.error((e as Error).message) }
}

async function batalkanLunas() {
  try {
    o.value = await post<OrderDetail>(`/order/${props.id}/batal-lunas`, { alasan: alasanBayar.value.trim() })
    pesan.success('Tanda lunas dibatalkan.')
    batalBayar.value = false
    alasanBayar.value = ''
  } catch (e) { pesan.error((e as Error).message) }
}

function bukaTab(name: string) {
  window.open(router.resolve({ name, params: { id: props.id } }).href, '_blank')
}

async function konfirmasiBatal() {
  if (!batal.value) return
  try {
    const url = batal.value.jenis === 'order' ? `/order/${batal.value.id}/batal` : `/order/item/${batal.value.id}/batal`
    o.value = await post<OrderDetail>(url, { alasan: alasan.value.trim() })
    pesan.success(batal.value.jenis === 'order' ? 'Order dibatalkan.' : `${batal.value.label} dibatalkan.`)
    batal.value = null
    alasan.value = ''
  } catch (e) {
    pesan.error((e as Error).message)
  }
}
</script>

<template>
  <p v-if="galat" class="galat">{{ galat }}</p>
  <div v-else-if="o">
    <header class="kepala">
      <div>
        <p class="redup kecil">No. lab</p>
        <h1 class="kode no-lab">{{ o.no_lab }} <span v-if="o.prioritas === 'CITO'" class="cito">CITO</span></h1>
        <p class="redup kecil">Order {{ tanggalJam(o.tgl_order) }}<template v-if="o.tgl_selesai">, selesai {{ tanggalJam(o.tgl_selesai) }}</template></p>
      </div>
      <div class="aksi">
        <NButton v-if="bisaLabel" @click="bukaTab('cetak-label')">Cetak label</NButton>
        <NButton v-if="bisaHasil" type="primary" @click="router.push({ name: 'hasil-order', params: { id: o.id } })">Buka hasil</NButton>
        <NButton v-if="bisaCetak" @click="bukaTab('cetak-hasil')">Cetak hasil</NButton>
        <NButton v-if="sesi.pengguna?.peran === 'ADMIN'" quaternary @click="eksporPasien"
          title="Seluruh data pasien ini dalam satu berkas, untuk permintaan pasien atas datanya (UU PDP). Tercatat di audit log.">Unduh data pasien</NButton>
        <NButton v-if="bisaBatal" quaternary type="error" @click="batal = { jenis: 'order', id: o.id, label: o.no_lab }">Batalkan order</NButton>
      </div>
    </header>
    <section class="panel blok"><JejakStatus :status="o.status" /></section>
    <p v-if="o.alasan_batal" class="batal-info">Dibatalkan: {{ o.alasan_batal }}</p>

    <div class="dua">
      <section class="panel blok">
        <h2>Pasien</h2>
        <dl>
          <dt>Nama</dt><dd><strong>{{ o.pasien.nama }}</strong></dd>
          <dt>No. RM</dt><dd class="kode">{{ o.pasien.no_rm }}</dd>
          <dt>Jenis kelamin, umur</dt><dd>{{ o.pasien.jk === 'L' ? 'Laki-laki' : 'Perempuan' }}, {{ o.pasien.umur }}</dd>
          <dt>Tanggal lahir</dt><dd>{{ tanggal(o.pasien.tgl_lahir) }}</dd>
          <dt>Dokter pengirim</dt><dd>{{ o.dokter?.nama ?? '-' }}</dd>
          <dt>Unit</dt><dd>{{ o.unit?.nama ?? '-' }}</dd>
          <dt>Penjamin</dt><dd>{{ o.penjamin?.nama ?? '-' }}</dd>
          <dt>Diagnosa klinis</dt><dd>{{ o.diagnosa_klinis ?? '-' }}</dd>
        </dl>
      </section>
      <section class="panel blok">
        <h2>Tabung</h2>
        <table class="tabel">
          <thead><tr><th>Barcode</th><th>Tipe</th><th>Status</th><th>Diambil</th><th>Diterima</th></tr></thead>
          <tbody>
            <tr v-for="s in o.spesimen" :key="s.id" :class="{ ditolak: s.status === 'DITOLAK' }">
              <td class="kode">{{ s.barcode }}</td>
              <td>{{ s.tipe_nama }} <span class="redup">{{ s.warna_tabung }}</span></td>
              <td>{{ NAMA_STATUS_SPESIMEN[s.status] }}<span v-if="s.alasan_tolak" class="redup"> ({{ s.alasan_tolak }})</span></td>
              <td>{{ jam(s.waktu_ambil) }}</td><td>{{ jam(s.waktu_terima) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>

    <section class="panel blok">
      <h2>Pemeriksaan</h2>
      <table class="tabel">
        <thead><tr><th>Kode</th><th>Nama</th><th class="kanan">Tarif</th><th></th></tr></thead>
        <tbody>
          <tr v-for="i in o.items" :key="i.id" :class="{ ditolak: i.status === 'BATAL' }">
            <td class="kode">{{ i.test_kode }}</td><td>{{ i.test_nama }}<span v-if="i.status === 'BATAL'" class="redup"> (batal)</span></td>
            <td class="kanan">{{ rupiah(i.harga) }}</td>
            <td class="kanan">
              <NButton v-if="bisaBatal && i.status === 'AKTIF' && o.items.filter((x) => x.status === 'AKTIF').length > 1"
                size="tiny" quaternary @click="batal = { jenis: 'item', id: i.id, label: i.test_nama }">Batalkan</NButton>
            </td>
          </tr>
        </tbody>
        <tfoot><tr><td></td><td><strong>Total</strong></td><td class="kanan"><strong>{{ rupiah(o.total_harga) }}</strong></td><td></td></tr></tfoot>
      </table>
      <div class="bayar">
        <p v-if="o.lunas_at" class="lunas">Lunas, dicatat {{ o.lunas_oleh }} {{ tanggalJam(o.lunas_at) }}</p>
        <p v-else class="redup">Belum ditandai lunas.<template v-if="sesi.pengguna?.peran === 'KASIR'"> Hasil baru bisa dicetak kasir setelah lunas.</template></p>
        <template v-if="kasir && o.status !== 'BATAL'">
          <NButton v-if="!o.lunas_at" type="primary" size="small" @click="tandaiLunas">Tandai lunas</NButton>
          <NButton v-else size="small" quaternary @click="batalBayar = true">Batalkan tanda lunas</NButton>
        </template>
      </div>
    </section>

    <NModal :show="batalBayar" preset="dialog" type="warning" title="Batalkan tanda lunas?" positive-text="Batalkan tanda lunas"
      negative-text="Kembali" :positive-button-props="{ disabled: !alasanBayar.trim() }"
      @positive-click="batalkanLunas" @negative-click="batalBayar = false" @close="batalBayar = false">
      <p>Dipakai bila salah menandai. Tercatat di audit log.</p>
      <NInput v-model:value="alasanBayar" placeholder="Alasan (wajib)" autofocus />
    </NModal>

    <NModal :show="!!batal" preset="dialog" type="warning" :title="batal?.jenis === 'order' ? `Batalkan order ${batal?.label}?` : `Batalkan ${batal?.label}?`"
      positive-text="Batalkan" negative-text="Kembali" :positive-button-props="{ disabled: !alasan.trim() }"
      @positive-click="konfirmasiBatal" @negative-click="batal = null" @close="batal = null">
      <p>Pembatalan tercatat di audit log. Hanya bisa bila belum ada hasil.</p>
      <NInput v-model:value="alasan" placeholder="Alasan pembatalan (wajib)" autofocus />
    </NModal>
  </div>
</template>

<style scoped>
.kepala { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; flex-wrap: wrap; margin-bottom: 0.9rem; }
.kecil { margin: 0; font-size: 0.85rem; }
.no-lab { font-size: 1.9rem; font-weight: 700; display: flex; align-items: baseline; gap: 0.6rem; }
.no-lab .cito { font-family: var(--sans); font-size: 1rem; }
.aksi { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.blok { padding: 0.9rem 1.1rem; margin-bottom: 1rem; }
.blok h2 { margin-bottom: 0.6rem; }
.dua { display: grid; grid-template-columns: 1fr 1.2fr; gap: 1rem; }
dl { display: grid; grid-template-columns: 160px 1fr; gap: 0.3rem 0.8rem; margin: 0; }
dt { color: var(--ink-3); }
dd { margin: 0; }
.tabel { width: 100%; border-collapse: collapse; }
.tabel th { text-align: left; font-weight: 700; color: var(--ink-2); border-bottom: 1px solid var(--rule); padding: 0.35rem 0.4rem; font-size: 0.88rem; }
.tabel td { padding: 0.4rem; border-bottom: 1px solid var(--rule-2); }
.tabel tfoot td { border-bottom: 0; }
.tabel .kanan { text-align: right; }
.ditolak td { color: var(--ink-3); }
.batal-info { color: var(--critical); margin: -0.4rem 0 1rem; }
.bayar { display: flex; align-items: center; justify-content: flex-end; gap: 0.8rem; margin-top: 0.7rem; }
.bayar p { margin: 0; }
.lunas { color: var(--good); font-weight: 700; }
.galat { color: var(--critical); }
@media (max-width: 1000px) { .dua { grid-template-columns: 1fr; } }
</style>
