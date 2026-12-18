<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NInput, NModal, NSelect, useMessage } from 'naive-ui'
import { GalatApi, post } from '@/api/client'
import type { HasilScan, SpesimenInfo } from '@/api/tipe'
import { jam, tanggal } from '@/lib/format'
import KolomScan from '@/components/KolomScan.vue'

const router = useRouter()
const pesan = useMessage()
const scan = ref<InstanceType<typeof KolomScan> | null>(null)
const sibuk = ref(false)
const kini = ref<{ ok: boolean; teks: string; s?: SpesimenInfo; pengganti?: SpesimenInfo | null } | null>(null)
const riwayat = ref<{ waktu: string; barcode: string; teks: string; ok: boolean }[]>([])
const tolakBuka = ref(false)
const alasan = ref<string | null>(null)
const keterangan = ref('')
const ALASAN = [
  { label: 'Hemolisis', value: 'HEMOLISIS' }, { label: 'Lipemik', value: 'LIPEMIK' },
  { label: 'Volume kurang', value: 'VOLUME_KURANG' }, { label: 'Label salah', value: 'LABEL_SALAH' },
  { label: 'Lewat batas stabilitas', value: 'LEWAT_STABILITAS' }, { label: 'Lainnya', value: 'LAINNYA' },
]
/** Tabung yang diambil terlalu lama: analis memilih tolak (dianjurkan) atau tetap terima (dicatat di audit). */
const stabil = ref<{ barcode: string; teks: string } | null>(null)

function catat(barcode: string, teks: string, ok: boolean) {
  riwayat.value.unshift({ waktu: new Date().toISOString(), barcode, teks, ok })
  riwayat.value = riwayat.value.slice(0, 15)
}

async function terima(barcode: string, konfirmasi_stabilitas = false) {
  sibuk.value = true
  try {
    const r = await post<HasilScan>('/spesimen/terima', { barcode, konfirmasi_stabilitas })
    kini.value = { ok: true, teks: konfirmasi_stabilitas ? 'Diterima (lewat stabilitas)' : 'Diterima', s: r.spesimen }
    catat(r.spesimen.barcode, `Diterima${konfirmasi_stabilitas ? ' lewat stabilitas' : ''}, ${r.spesimen.pasien_nama}`, true)
  } catch (e) {
    if (e instanceof GalatApi && e.kode === 'LEWAT_STABILITAS') {
      stabil.value = { barcode, teks: e.message }
      return
    }
    kini.value = { ok: false, teks: (e as Error).message }
    catat(barcode.toUpperCase(), (e as Error).message, false)
  } finally {
    sibuk.value = false
  }
}

async function tolakLewatStabilitas() {
  if (!stabil.value) return
  const barcode = stabil.value.barcode
  stabil.value = null
  try {
    const r = await post<HasilScan>('/spesimen/tolak', { barcode, alasan: 'LEWAT_STABILITAS' })
    kini.value = { ok: false, teks: 'Ditolak: lewat batas stabilitas', s: r.spesimen, pengganti: r.pengganti }
    catat(r.spesimen.barcode, `Ditolak (lewat stabilitas), pengganti ${r.pengganti?.barcode}`, false)
    pesan.warning(`Tabung ditolak. Tabung pengganti ${r.pengganti?.barcode} perlu diambil ulang.`)
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    scan.value?.fokus()
  }
}

async function terimaTetap() {
  if (!stabil.value) return
  const barcode = stabil.value.barcode
  stabil.value = null
  await terima(barcode, true)
  scan.value?.fokus()
}

async function tolak() {
  if (!kini.value?.s || !alasan.value) return
  try {
    const r = await post<HasilScan>('/spesimen/tolak', { barcode: kini.value.s.barcode, alasan: alasan.value, keterangan: keterangan.value || null })
    kini.value = { ok: false, teks: `Ditolak: ${r.spesimen.alasan_tolak}`, s: r.spesimen, pengganti: r.pengganti }
    catat(r.spesimen.barcode, `Ditolak (${r.spesimen.alasan_tolak}), pengganti ${r.pengganti?.barcode}`, false)
    pesan.warning(`Tabung ditolak. Tabung pengganti ${r.pengganti?.barcode} perlu diambil ulang.`)
    tolakBuka.value = false
    alasan.value = null
    keterangan.value = ''
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    scan.value?.fokus()
  }
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Penerimaan sampel</h1>
      <p>Scan setiap tabung yang datang ke lab. Tabung yang tidak layak bisa ditolak, dan sistem membuat label pengganti.</p>
    </header>
    <div class="tata">
      <div>
        <section class="panel blok"><KolomScan ref="scan" label="Scan tabung masuk" :sibuk="sibuk" @scan="terima" /></section>
        <section v-if="kini" class="panel hasil" :class="kini.ok ? 'ok' : 'gagal'" aria-live="polite">
          <p class="status-besar">{{ kini.teks }}</p>
          <template v-if="kini.s">
            <p class="nama">{{ kini.s.pasien_nama }} <span class="redup">no. lab</span> <span class="kode">{{ kini.s.no_lab }}</span></p>
            <p><span class="kode">{{ kini.s.barcode }}</span> {{ kini.s.tipe_nama }} <span class="redup">({{ kini.s.warna_tabung }})</span>
              <span v-if="kini.s.prioritas === 'CITO'" class="cito">CITO</span></p>
            <p class="redup">{{ kini.s.no_rm }}, {{ kini.s.jk === 'L' ? 'laki-laki' : 'perempuan' }}, lahir {{ tanggal(kini.s.tgl_lahir) }}</p>
            <p v-if="kini.pengganti" class="pengganti">Tabung pengganti: <span class="kode">{{ kini.pengganti.barcode }}</span>
              <NButton size="small" @click="router.push({ name: 'order-detail', params: { id: kini.s.order_id } })">Buka order</NButton>
            </p>
            <div v-if="kini.s.status === 'DITERIMA'" class="aksi">
              <NButton type="error" ghost @click="tolakBuka = true">Tolak tabung ini</NButton>
            </div>
          </template>
        </section>
      </div>
      <aside class="panel blok">
        <h2>Scan terakhir</h2>
        <p v-if="!riwayat.length" class="redup">Belum ada.</p>
        <ol class="riwayat">
          <li v-for="(r, i) in riwayat" :key="i" :class="{ gagal: !r.ok }">
            <span class="redup">{{ jam(r.waktu) }}</span> <span class="kode">{{ r.barcode }}</span><br />{{ r.teks }}
          </li>
        </ol>
      </aside>
    </div>

    <NModal :show="!!stabil" preset="dialog" type="warning" title="Sampel lewat batas stabilitas"
      positive-text="Tolak, minta sampel baru" negative-text="Tetap terima" @positive-click="tolakLewatStabilitas"
      @negative-click="terimaTetap" @close="stabil = null">
      <p>{{ stabil?.teks }}</p>
      <p class="redup">Tetap terima hanya bila sampel disimpan sesuai syarat (mis. didinginkan). Keputusan ini dicatat di audit log
        dan hasilnya ditandai "lewat stabilitas".</p>
    </NModal>

    <NModal v-model:show="tolakBuka" preset="dialog" type="warning" title="Tolak tabung" positive-text="Tolak" negative-text="Batal"
      :positive-button-props="{ disabled: !alasan || (alasan === 'LAINNYA' && !keterangan.trim()) }" @positive-click="tolak">
      <p>Hasil draf dari tabung ini dikosongkan, dan sistem membuat tabung pengganti.</p>
      <NSelect v-model:value="alasan" :options="ALASAN" placeholder="Alasan penolakan" />
      <NInput v-if="alasan === 'LAINNYA'" v-model:value="keterangan" placeholder="Keterangan" style="margin-top: 0.5rem" maxlength="80" />
    </NModal>
  </div>
</template>

<style scoped>
.tata { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 1rem; align-items: start; }
.blok { padding: 1rem 1.1rem; margin-bottom: 1rem; }
.hasil { padding: 1.1rem 1.3rem; border-left: 6px solid var(--good); }
.hasil.gagal { border-left-color: var(--critical); }
.hasil p { margin: 0.2rem 0; }
.status-besar { font-size: 1.6rem; font-weight: 900; }
.ok .status-besar { color: var(--good); }
.gagal .status-besar { color: var(--critical); }
.nama { font-size: 1.25rem; font-weight: 700; }
.hasil .cito { margin-left: 0.5rem; }
.pengganti { display: flex; gap: 0.6rem; align-items: center; margin-top: 0.6rem !important; }
.aksi { margin-top: 0.8rem; }
.riwayat { list-style: none; padding: 0; margin: 0; font-size: 0.88rem; }
.riwayat li { padding: 0.35rem 0; border-top: 1px solid var(--rule-2); }
.riwayat li.gagal { color: var(--critical); }
@media (max-width: 1000px) { .tata { grid-template-columns: 1fr; } }
</style>
