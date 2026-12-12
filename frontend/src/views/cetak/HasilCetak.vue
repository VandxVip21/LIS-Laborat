<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { get } from '@/api/client'
import type { OrderDetail } from '@/api/tipe'
import { tanggal, tanggalJam } from '@/lib/format'
import { useSesi } from '@/stores/sesi'
import QRCode from 'qrcode'

interface BarisCetak { kode: string; nama: string; nilai: string | null; flag: string | null; satuan: string | null; rujukan_teks: string | null; metode: string | null; catatan: string | null; revisi: number }
interface DataCetak {
  pengaturan: Record<string, string>
  order: OrderDetail
  sementara: boolean
  kategori: { nama: string; baris: BarisCetak[] }[]
  validator: { nama: string; no_sip: string | null; waktu: string } | null
  dokumen: { kode: string; diterbitkan: string } | null
}
const props = defineProps<{ id: string }>()
const sesi = useSesi()
const data = ref<DataCetak | null>(null)
const galat = ref('')
const dicetak = new Date().toISOString()

const qr = ref('')
const urlVerifikasi = computed(() => (data.value?.dokumen ? `${location.origin}/v/${data.value.dokumen.kode}` : ''))
onMounted(async () => {
  try { data.value = await get<DataCetak>(`/cetak/hasil/${props.id}`) } catch (e) { galat.value = (e as Error).message }
  if (urlVerifikasi.value) qr.value = await QRCode.toDataURL(urlVerifikasi.value, { margin: 0, width: 160, errorCorrectionLevel: 'M' })
})
const adaMetode = computed(() => data.value?.kategori.some((k) => k.baris.some((b) => b.metode)) ?? false)
const menyimpang = (f: string | null) => !!f && f !== 'N'
const cetak = () => window.print()
</script>

<template>
  <div class="layar">
    <div class="alat">
      <button type="button" class="tombol" :disabled="!data" @click="cetak">Cetak</button>
      <span v-if="data?.sementara" class="peringatan">Sebagian hasil belum divalidasi. Cetakan ini ditandai hasil sementara.</span>
    </div>
    <p v-if="galat" class="galat">{{ galat }}</p>
    <article v-if="data" class="kertas">
      <header class="kop">
        <img v-if="data.pengaturan.rs_logo" :src="data.pengaturan.rs_logo" alt="" class="logo" />
        <div>
          <p class="rs">{{ data.pengaturan.rs_nama }}</p>
          <p v-if="data.pengaturan.rs_alamat">{{ data.pengaturan.rs_alamat }}</p>
          <p v-if="data.pengaturan.rs_telepon">Telepon {{ data.pengaturan.rs_telepon }}</p>
        </div>
      </header>

      <h1>Hasil pemeriksaan laboratorium</h1>
      <p v-if="data.sementara" class="sementara">Hasil sementara. Sebagian pemeriksaan belum divalidasi dokter.</p>

      <dl class="identitas">
        <div><dt>Nama</dt><dd><strong>{{ data.order.pasien.nama }}</strong></dd></div>
        <div><dt>No. lab</dt><dd class="kode">{{ data.order.no_lab }}</dd></div>
        <div><dt>No. RM</dt><dd>{{ data.order.pasien.no_rm }}</dd></div>
        <div><dt>Tanggal order</dt><dd>{{ tanggalJam(data.order.tgl_order) }}</dd></div>
        <div><dt>Jenis kelamin / umur</dt><dd>{{ data.order.pasien.jk === 'L' ? 'Laki-laki' : 'Perempuan' }}, {{ data.order.pasien.umur }}</dd></div>
        <div v-if="data.order.dokter"><dt>Dokter pengirim</dt><dd>{{ data.order.dokter.nama }}</dd></div>
        <div><dt>Tanggal lahir</dt><dd>{{ tanggal(data.order.pasien.tgl_lahir) }}</dd></div>
        <div v-if="data.order.unit"><dt>Ruang / unit</dt><dd>{{ data.order.unit.nama }}</dd></div>
        <div v-if="data.order.diagnosa_klinis"><dt>Diagnosa klinis</dt><dd>{{ data.order.diagnosa_klinis }}</dd></div>
        <div v-if="data.order.penjamin"><dt>Penjamin</dt><dd>{{ data.order.penjamin.nama }}</dd></div>
      </dl>

      <table class="hasil">
        <thead>
          <tr><th>Pemeriksaan</th><th class="nilai">Hasil</th><th class="flag-k">Flag</th><th>Nilai rujukan</th><th>Satuan</th><th v-if="adaMetode">Metode</th></tr>
        </thead>
        <template v-for="k in data.kategori" :key="k.nama">
          <tbody class="kategori">
            <tr class="judul-kat"><th :colspan="adaMetode ? 6 : 5">{{ k.nama }}</th></tr>
            <template v-for="b in k.baris" :key="b.kode">
              <tr :class="{ tebal: menyimpang(b.flag) }">
                <td>{{ b.nama }}<span v-if="b.revisi" class="revisi"> (revisi ke-{{ b.revisi }})</span></td>
                <td class="nilai">{{ b.nilai ?? '' }}</td>
                <td class="flag-k">{{ menyimpang(b.flag) ? b.flag : '' }}</td>
                <td>{{ b.rujukan_teks ?? '' }}</td>
                <td>{{ b.satuan ?? '' }}</td>
                <td v-if="adaMetode">{{ b.metode ?? '' }}</td>
              </tr>
              <tr v-if="b.catatan" class="catatan"><td :colspan="adaMetode ? 6 : 5">Catatan {{ b.nama }}: {{ b.catatan }}</td></tr>
            </template>
          </tbody>
        </template>
      </table>
      <p class="keterangan">L/H: di bawah/di atas nilai rujukan. LL/HH: nilai kritis, sudah dilaporkan ke pengirim.</p>

      <footer class="penutup">
        <div v-if="data.dokumen" class="keaslian">
          <img v-if="qr" :src="qr" alt="Kode QR verifikasi keaslian" />
          <p>Pindai untuk memeriksa keaslian dan memastikan tidak ada revisi yang lebih baru.<br />
            <span class="kode-dok">{{ urlVerifikasi }}</span></p>
        </div>
        <div class="validator" v-if="data.validator">
          <p>Divalidasi secara elektronik oleh</p>
          <p class="nama">{{ data.validator.nama }}</p>
          <p v-if="data.validator.no_sip">{{ /^sip/i.test(data.validator.no_sip) ? '' : 'SIP ' }}{{ data.validator.no_sip }}</p>
          <p>{{ tanggalJam(data.validator.waktu) }}</p>
        </div>
        <p class="dicetak">Dicetak {{ tanggalJam(dicetak) }} oleh {{ sesi.pengguna?.nama }}.
          <template v-if="data.pengaturan.lab_penanggung_jawab">Penanggung jawab laboratorium: {{ data.pengaturan.lab_penanggung_jawab }}.</template></p>
      </footer>
    </article>
  </div>
</template>

<style>
@page { size: A4; margin: 15mm; }
@media print { html, body { background: #fff !important; } }
</style>

<style scoped>
.layar { background: #e9eceb; min-height: 100vh; padding: 1rem 0 2rem; }
.alat { width: 210mm; margin: 0 auto 0.8rem; display: flex; gap: 1rem; align-items: center; }
.tombol { font: inherit; font-weight: 700; padding: 0.45rem 1.4rem; border: 0; border-radius: 4px; background: var(--steel); color: #fff; cursor: pointer; }
.peringatan { color: var(--warning-ink); }
.galat { width: 210mm; margin: 0 auto; color: var(--critical); }
.kertas { width: 210mm; min-height: 297mm; margin: 0 auto; background: #fff; padding: 15mm; box-sizing: border-box; color: #000;
  font-family: Lato, Arial, sans-serif; font-size: 10pt; line-height: 1.35; }
.kop { display: flex; gap: 5mm; align-items: center; border-bottom: 1.5pt solid #000; padding-bottom: 3mm; }
.kop p { margin: 0; }
.logo { height: 18mm; }
.rs { font-size: 15pt; font-weight: 900; }
h1 { font-size: 12.5pt; text-align: center; margin: 5mm 0 3mm; }
.sementara { text-align: center; font-weight: 900; border: 1pt solid #000; padding: 1.5mm; margin: 0 0 3mm; }
.identitas { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6mm 8mm; margin: 0 0 4mm; }
.identitas div { display: grid; grid-template-columns: 34mm 1fr; }
.identitas dt { color: #333; }
.identitas dd { margin: 0; }
.identitas dd::before { content: ': '; font-family: Lato, Arial, sans-serif; }
.hasil { width: 100%; border-collapse: collapse; }
.hasil thead th { text-align: left; border-top: 1pt solid #000; border-bottom: 1pt solid #000; padding: 1.4mm 1.5mm; font-weight: 700; }
.hasil td { padding: 1.1mm 1.5mm; border-bottom: 0.4pt solid #bbb; vertical-align: top; }
.hasil tr { break-inside: avoid; page-break-inside: avoid; }
.judul-kat th { text-align: left; padding: 2.5mm 1.5mm 1mm; font-weight: 900; break-after: avoid; page-break-after: avoid; }
.nilai { text-align: right; font-variant-numeric: tabular-nums; width: 22mm; }
.flag-k { width: 11mm; text-align: center; }
.tebal td.nilai, .tebal td.flag-k { font-weight: 900; }
.revisi { font-size: 8.5pt; font-style: italic; }
.catatan td { font-style: italic; color: #333; }
.keterangan { font-size: 8.5pt; color: #333; margin: 2mm 0 0; }
.penutup { margin-top: 8mm; break-inside: avoid; page-break-inside: avoid; display: flex; flex-wrap: wrap; align-items: flex-end; gap: 4mm; }
.keaslian { display: flex; gap: 3mm; align-items: flex-end; width: 95mm; font-size: 7.5pt; color: #333; }
.keaslian img { width: 22mm; height: 22mm; }
.keaslian p { margin: 0; }
.kode-dok { font-family: ui-monospace, monospace; word-break: break-all; }
.dicetak { flex-basis: 100%; }
.validator { margin-left: auto; width: 70mm; text-align: center; }
.validator p { margin: 0; }
.validator .nama { font-weight: 700; margin-top: 10mm; }
.dicetak { font-size: 8pt; color: #444; margin-top: 6mm; }
@media print {
  .layar { background: none; padding: 0; min-height: 0; }
  .alat { display: none; }
  .kertas { width: auto; min-height: 0; padding: 0; margin: 0; }
}
</style>
