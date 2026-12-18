<script setup lang="ts">
import IsianTanggal from '@/components/IsianTanggal.vue'
import { computed, onMounted, ref } from 'vue'
import { NButton, NInput, NInputNumber, NSelect, useDialog, useMessage } from 'naive-ui'
import { get, post, put } from '@/api/client'
import type { Opname } from '@/api/inventory'
import { jumlah, tanggal, tanggalJam } from '@/lib/format'
import { useSesi } from '@/stores/sesi'
import { bulanIni, useAcuan } from './opsi'

const sesi = useSesi()
const pesan = useMessage()
const dialog = useDialog()
const acuan = useAcuan()
const kepala = computed(() => sesi.punyaPeran('ADMIN', 'KOORDINATOR'))
const daftar = ref<Opname[]>([])
const lembar = ref<Opname | null>(null)
const isian = ref<Record<number, { qty_fisik: number | null; alasan: string }>>({})
const baru = ref({ periode: bulanIni(), lokasi_id: null as number | null })

async function muat() { daftar.value = await get<Opname[]>('/inventory/opname') }
onMounted(() => { acuan.muat('lokasi'); muat() })

function pasang(o: Opname) {
  lembar.value = o
  isian.value = Object.fromEntries((o.item ?? []).map((i) => [i.id, { qty_fisik: i.qty_fisik !== null ? Number(i.qty_fisik) : null, alasan: i.alasan ?? '' }]))
}
async function buka(id: number) { pasang(await get<Opname>(`/inventory/opname/${id}`)) }
async function buat() {
  try {
    const o = await post<Opname>('/inventory/opname', baru.value)
    pesan.success(`Lembar opname ${o.lokasi} ${o.periode} dibuat: ${o.item?.length ?? 0} batch.`)
    pasang(o)
    muat()
  } catch (e) { pesan.error((e as Error).message) }
}
const selisih = (id: number, sistem: number | string) => {
  const f = isian.value[id]?.qty_fisik
  return f === null || f === undefined ? null : Math.round((f - Number(sistem)) * 1000) / 1000
}
const bisaIsi = computed(() => !!lembar.value && ['DRAFT', 'DIHITUNG'].includes(lembar.value.status))
const terisi = computed(() => Object.values(isian.value).filter((x) => x.qty_fisik !== null).length)

async function simpan(ajukan: boolean) {
  if (!lembar.value) return
  const isi = Object.entries(isian.value).filter(([, v]) => v.qty_fisik !== null)
    .map(([id, v]) => ({ detail_id: Number(id), qty_fisik: v.qty_fisik, alasan: v.alasan.trim() || null }))
  try {
    pasang(await put<Opname>(`/inventory/opname/${lembar.value.id}?ajukan=${ajukan}`, isi))
    pesan.success(ajukan ? 'Hitungan diajukan ke koordinator.' : 'Hitungan disimpan.')
    muat()
  } catch (e) { pesan.error((e as Error).message) }
}
function setujui() {
  if (!lembar.value) return
  const n = (lembar.value.item ?? []).filter((i) => Number(i.selisih ?? 0) !== 0).length
  dialog.warning({
    title: 'Setujui opname',
    content: `${n} batch berselisih akan dikoreksi sebagai mutasi penyesuaian, dan pemakaian tertunda di lokasi ini ditutup. Tidak bisa dibatalkan.`,
    positiveText: 'Setujui', negativeText: 'Batal',
    onPositiveClick: async () => {
      try { pasang(await post<Opname>(`/inventory/opname/${lembar.value!.id}/setujui`)); pesan.success('Opname disetujui.'); muat() } catch (e) { pesan.error((e as Error).message) }
    },
  })
}
const NAMA_STATUS: Record<string, string> = { DRAFT: 'Sedang dihitung', DIHITUNG: 'Menunggu persetujuan', DISETUJUI: 'Disetujui' }
const nada = (s: string) => ({ DRAFT: 'netral', DIHITUNG: 'waspada', DISETUJUI: 'baik' }[s] ?? 'netral')
</script>

<template>
  <div>
    <div class="baris-alat">
      <label class="bulan"><span>Periode</span><IsianTanggal v-model="baru.periode" jenis="month" :maks="bulanIni()" /></label>
      <label><span class="lbl">Lokasi</span><NSelect v-model:value="baru.lokasi_id" :options="acuan.opsiLokasi()" placeholder="Pilih lokasi" style="width: 230px" /></label>
      <NButton type="primary" :disabled="!baru.lokasi_id" class="turun" @click="buat">Buat lembar hitung</NButton>
      <p class="bantuan turun">Jumlah sistem difoto saat lembar dibuat. Hitung fisik, isi alasan untuk setiap selisih, lalu ajukan.</p>
    </div>

    <p v-if="!daftar.length" class="kosong">Belum ada opname.</p>
    <table v-else class="tabel">
      <thead><tr><th>Periode</th><th>Lokasi</th><th>Dibuat</th><th>Status</th><th /></tr></thead>
      <tbody>
        <tr v-for="o in daftar" :key="o.id" :class="{ dipilih: lembar?.id === o.id }">
          <td>{{ o.periode }}</td><td>{{ o.lokasi }}</td><td>{{ tanggalJam(o.created_at) }}</td>
          <td><span class="status" :class="nada(o.status)">{{ NAMA_STATUS[o.status] }}</span></td>
          <td class="aksi"><NButton size="tiny" quaternary @click="buka(o.id)">Buka</NButton></td>
        </tr>
      </tbody>
    </table>

    <section v-if="lembar" class="bagian">
      <div class="baris-alat">
        <h2>Opname {{ lembar.lokasi }} {{ lembar.periode }}</h2>
        <span class="status" :class="nada(lembar.status)">{{ NAMA_STATUS[lembar.status] }}</span>
        <span v-if="lembar.approved_at" class="redup">disetujui {{ tanggalJam(lembar.approved_at) }} oleh {{ lembar.approved_by }}</span>
        <span v-else class="redup dorong">{{ terisi }} dari {{ lembar.item?.length ?? 0 }} baris terisi</span>
      </div>
      <p v-if="!lembar.item?.length" class="kosong">Tidak ada batch berisi di lokasi ini saat lembar dibuat.</p>
      <table v-else class="tabel">
        <thead><tr><th>Barang</th><th>Lot</th><th>ED</th><th class="angka">Sistem</th><th>Fisik</th><th class="angka">Selisih</th><th>Alasan selisih</th></tr></thead>
        <tbody>
          <tr v-for="i in lembar.item" :key="i.id">
            <td>{{ i.barang }} <span class="kode redup">{{ i.batch_kode }}</span></td><td class="kode">{{ i.no_lot }}</td><td>{{ tanggal(i.tgl_expired) }}</td>
            <td class="angka">{{ jumlah(i.qty_sistem) }} {{ i.satuan }}</td>
            <td>
              <NInputNumber v-if="bisaIsi" v-model:value="isian[i.id]!.qty_fisik" :min="0" size="small" :show-button="false" style="width: 110px" />
              <template v-else>{{ jumlah(i.qty_fisik) }}</template>
            </td>
            <td class="angka">
              <template v-if="selisih(i.id, i.qty_sistem) !== null">
                <span :class="{ minus: selisih(i.id, i.qty_sistem)! < 0, plus: selisih(i.id, i.qty_sistem)! > 0 }">{{ selisih(i.id, i.qty_sistem)! > 0 ? '+' : '' }}{{ jumlah(selisih(i.id, i.qty_sistem)) }}</span>
              </template>
            </td>
            <td>
              <NInput v-if="bisaIsi && selisih(i.id, i.qty_sistem)" v-model:value="isian[i.id]!.alasan" size="small"
                :status="isian[i.id]!.alasan.trim() ? undefined : 'warning'" placeholder="mis. tumpah, tidak dicatat" />
              <template v-else>{{ i.alasan }}</template>
            </td>
          </tr>
        </tbody>
      </table>
      <div class="tombol-kanan">
        <template v-if="bisaIsi">
          <NButton @click="simpan(false)">Simpan sementara</NButton>
          <NButton type="primary" @click="simpan(true)">{{ lembar.status === 'DIHITUNG' ? 'Ajukan ulang' : 'Ajukan ke koordinator' }}</NButton>
        </template>
        <NButton v-if="kepala && lembar.status === 'DIHITUNG'" type="warning" @click="setujui">Setujui dan koreksi stok</NButton>
      </div>
    </section>
  </div>
</template>

<style scoped>
.baris-alat { align-items: flex-start; }
.baris-alat h2 { margin: 0; }
.bulan span, .lbl { display: block; font-weight: 700; font-size: 0.88rem; margin-bottom: 0.25rem; }
.bulan input { font: inherit; padding: 0.3rem 0.5rem; border: 1px solid var(--rule); border-radius: 4px; }
.turun { margin-top: 1.45rem; }
.bantuan.turun { max-width: 420px; margin-top: 1.2rem; }
.aksi { text-align: right; }
tr.dipilih td { background: var(--steel-bg); }
.minus { color: var(--critical); font-weight: 700; }
.plus { color: var(--steel); font-weight: 700; }
</style>
