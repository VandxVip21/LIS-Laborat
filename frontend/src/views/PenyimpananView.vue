<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { NButton, NInput, NRadioButton, NRadioGroup, NSwitch, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import { tanggal, tanggalJam } from '@/lib/format'
import KolomScan from '@/components/KolomScan.vue'

interface Simpanan { barcode: string; tipe_nama: string; no_lab: string; order_status: string; pasien_nama: string; lokasi_simpan: string
  waktu_terima: string | null; waktu_simpan: string; boleh_dimusnahkan_mulai: string | null; boleh_dimusnahkan: boolean }
interface Info { barcode: string; tipe_nama: string; no_lab: string; pasien_nama: string; lokasi_simpan: string | null; waktu_musnah: string | null }

const pesan = useMessage()
const mode = ref<'simpan' | 'musnah'>('simpan')
const lokasi = ref(localStorage.getItem('lis-lokasi-simpan') ?? '')
watch(lokasi, (v) => localStorage.setItem('lis-lokasi-simpan', v))
const terakhir = ref<{ ok: boolean; teks: string; info?: Info } | null>(null)
const daftar = ref<Simpanan[]>([])
const jatuhTempo = ref(false)
const sibuk = ref(false)

async function muat() { daftar.value = await get<Simpanan[]>(`/spesimen/penyimpanan${jatuhTempo.value ? '?jatuh_tempo=true' : ''}`) }
watch(jatuhTempo, muat)
onMounted(muat)

async function scan(barcode: string) {
  if (mode.value === 'simpan' && !lokasi.value.trim()) { terakhir.value = { ok: false, teks: 'Isi lokasi penyimpanan dulu.' }; return }
  sibuk.value = true
  try {
    const r = mode.value === 'simpan'
      ? await post<{ spesimen: Info }>('/spesimen/simpan', { barcode, lokasi: lokasi.value.trim() })
      : await post<{ spesimen: Info }>('/spesimen/musnahkan', { barcode })
    terakhir.value = { ok: true, info: r.spesimen,
      teks: mode.value === 'simpan' ? `Disimpan di ${r.spesimen.lokasi_simpan}` : 'Dicatat sudah dimusnahkan' }
    muat()
  } catch (e) {
    terakhir.value = { ok: false, teks: (e as Error).message }
  } finally {
    sibuk.value = false
  }
}

async function musnahkan(s: Simpanan) {
  try {
    await post('/spesimen/musnahkan', { barcode: s.barcode })
    pesan.success(`${s.barcode} dicatat sudah dimusnahkan.`)
    muat()
  } catch (e) {
    pesan.error((e as Error).message)
  }
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Penyimpanan sampel</h1>
      <p>Catat di mana tabung disimpan setelah diperiksa, dan kapan dimusnahkan. Tabung boleh dimusnahkan setelah order selesai dan masa simpan lewat.</p>
    </header>
    <section class="panel scan-area">
      <NRadioGroup v-model:value="mode" class="mode">
        <NRadioButton value="simpan">Simpan</NRadioButton>
        <NRadioButton value="musnah">Musnahkan</NRadioButton>
      </NRadioGroup>
      <label v-if="mode === 'simpan'" class="lokasi"><span>Lokasi</span>
        <NInput v-model:value="lokasi" placeholder="mis. Kulkas 2 / Rak B" style="max-width: 320px" /></label>
      <KolomScan :label="mode === 'simpan' ? 'Scan tabung yang disimpan' : 'Scan tabung yang dimusnahkan'" :sibuk="sibuk" @scan="scan" />
      <div v-if="terakhir" class="hasil-scan" :class="terakhir.ok ? 'ok' : 'gagal'" role="status">
        <strong>{{ terakhir.teks }}</strong>
        <span v-if="terakhir.info"><span class="kode">{{ terakhir.info.barcode }}</span> · {{ terakhir.info.tipe_nama }} · {{ terakhir.info.pasien_nama }}</span>
      </div>
    </section>
    <div class="judul-daftar">
      <h2>Tersimpan ({{ daftar.length }})</h2>
      <label class="saring"><NSwitch v-model:value="jatuhTempo" size="small" /> Hanya yang sudah boleh dimusnahkan</label>
    </div>
    <p v-if="!daftar.length" class="redup">{{ jatuhTempo ? 'Belum ada tabung yang boleh dimusnahkan.' : 'Belum ada tabung yang dicatat tersimpan.' }}</p>
    <table v-else class="panel tabel">
      <thead><tr><th>Barcode</th><th>Tabung</th><th>Pasien</th><th>Lokasi</th><th>Diterima</th><th>Boleh dimusnahkan</th><th></th></tr></thead>
      <tbody>
        <tr v-for="s in daftar" :key="s.barcode">
          <td class="kode">{{ s.barcode }}</td>
          <td>{{ s.tipe_nama }}</td>
          <td>{{ s.pasien_nama }}</td>
          <td>{{ s.lokasi_simpan }}</td>
          <td>{{ s.waktu_terima ? tanggalJam(s.waktu_terima) : '–' }}</td>
          <td>
            <span v-if="s.boleh_dimusnahkan" class="siap">Sudah boleh</span>
            <span v-else-if="!['SELESAI', 'BATAL'].includes(s.order_status)" class="redup">Order belum selesai</span>
            <span v-else-if="s.boleh_dimusnahkan_mulai">Mulai {{ tanggal(s.boleh_dimusnahkan_mulai) }}</span>
          </td>
          <td><NButton v-if="s.boleh_dimusnahkan" size="small" @click="musnahkan(s)">Musnahkan</NButton></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.scan-area { padding: 1rem 1.2rem; display: flex; flex-direction: column; gap: 0.9rem; }
.lokasi span { display: block; font-weight: 700; margin-bottom: 0.35rem; }
.hasil-scan { border-left: 4px solid; padding: 0.6rem 0.9rem; display: flex; flex-direction: column; gap: 0.2rem; }
.hasil-scan.ok { border-color: var(--good); background: var(--good-bg); }
.hasil-scan.gagal { border-color: var(--critical); background: #fdecec; color: var(--critical); }
.judul-daftar { display: flex; align-items: center; gap: 1.2rem; margin: 1.4rem 0 0.6rem; }
.judul-daftar h2 { font-size: 1.1rem; margin: 0; }
.saring { display: flex; align-items: center; gap: 0.5rem; color: var(--ink-2); }
.tabel { width: 100%; border-collapse: separate; border-spacing: 0; }
.tabel th { text-align: left; padding: 0.5rem 0.7rem; border-bottom: 1px solid var(--rule); background: var(--page); }
.tabel td { padding: 0.5rem 0.7rem; border-bottom: 1px solid var(--rule-2); }
.siap { color: var(--good); font-weight: 700; }
</style>
