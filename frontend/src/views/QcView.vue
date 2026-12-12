<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NButton, NDatePicker, NForm, NFormItem, NInput, NModal, NSelect, NSwitch, useMessage } from 'naive-ui'
import { get, post, put } from '@/api/client'
import { tanggal, tanggalJam } from '@/lib/format'
import { useSesi } from '@/stores/sesi'
import GrafikLeveyJennings from '@/components/GrafikLeveyJennings.vue'

interface Material { id: number; alat_id: number; test_id: number; nama_kontrol: string; no_lot: string; level: string; target_mean: string
  target_sd: string; tgl_expired: string | null; aktif: boolean; test_kode: string; test_nama: string; alat_nama: string
  status_hari_ini: 'DITERIMA' | 'PERINGATAN' | 'DITOLAK' | null }
interface Qc { id: number; nilai: string; z_score: string | null; aturan_westgard: string | null; status: string; tindakan: string | null; user_nama: string; waktu: string }

const sesi = useSesi()
const pesan = useMessage()
const material = ref<Material[]>([])
const pilih = ref<number | null>(null)
const riwayat = ref<Qc[]>([])
const nilai = ref('')
const tindakan = ref('')
const galat = ref('')
const sibuk = ref(false)
const dipilih = computed(() => material.value.find((m) => m.id === pilih.value) ?? null)
const satuan = ref<Record<number, string | null>>({})

async function muat() {
  material.value = await get<Material[]>('/qc/material')
  if (pilih.value === null && material.value.length) pilih.value = material.value[0].id
}
async function muatRiwayat() { riwayat.value = pilih.value ? await get<Qc[]>(`/qc/hasil?material_id=${pilih.value}`) : [] }
watch(pilih, () => { nilai.value = ''; tindakan.value = ''; galat.value = ''; muatRiwayat() })
onMounted(async () => {
  await muat()
  const tes = await get<{ id: number; satuan: string | null }[]>('/master/pemeriksaan')
  satuan.value = Object.fromEntries(tes.map((t) => [t.id, t.satuan]))
})

const titik = computed(() => [...riwayat.value].reverse().slice(-30).map((q) => ({ id: q.id, z: Number(q.z_score ?? 0), nilai: q.nilai,
  status: q.status, aturan: q.aturan_westgard, waktu: q.waktu })))
const NAMA: Record<string, string> = { DITERIMA: 'Diterima', PERINGATAN: 'Peringatan', DITOLAK: 'Ditolak' }

async function simpan() {
  if (!dipilih.value) return
  galat.value = ''
  sibuk.value = true
  try {
    const r = await post<Qc>('/qc/hasil', { qc_material_id: dipilih.value.id, nilai: nilai.value.replace(',', '.'), tindakan: tindakan.value || null })
    if (r.status === 'DITOLAK') pesan.error(`QC ditolak (${r.aturan_westgard}). Hasil pasien ${dipilih.value.test_kode} tertahan sampai QC diulang dan diterima.`)
    else if (r.status === 'PERINGATAN') pesan.warning(`Peringatan ${r.aturan_westgard}. Hasil boleh dikeluarkan; perhatikan tren.`)
    else pesan.success('QC diterima.')
    nilai.value = ''
    tindakan.value = ''
    await Promise.all([muat(), muatRiwayat()])
  } catch (e) {
    galat.value = (e as Error).message
  } finally {
    sibuk.value = false
  }
}

// --- Material (admin) ---
const form = ref<Partial<Material> & { buka: boolean; expired: number | null }>({ buka: false, expired: null })
const opsiTes = ref<{ label: string; value: number }[]>([])
const opsiAlat = ref<{ label: string; value: number }[]>([])
const galatForm = ref('')
async function bukaForm(m?: Material) {
  galatForm.value = ''
  if (!opsiTes.value.length) {
    const [t, a] = await Promise.all([get<{ id: number; kode: string; nama: string; tipe_hasil: string }[]>('/master/pemeriksaan'), get<{ id: number; nama: string }[]>('/master/alat')])
    opsiTes.value = t.filter((x) => x.tipe_hasil === 'NUMERIK').map((x) => ({ label: `${x.kode} – ${x.nama}`, value: x.id }))
    opsiAlat.value = a.map((x) => ({ label: x.nama, value: x.id }))
  }
  form.value = m ? { ...m, buka: true, expired: m.tgl_expired ? Date.parse(m.tgl_expired) : null }
    : { buka: true, level: 'L1', aktif: true, expired: null }
}
async function simpanForm() {
  galatForm.value = ''
  const f = form.value
  const d = f.expired ? new Date(f.expired) : null
  const isi = { alat_id: f.alat_id, test_id: f.test_id, nama_kontrol: f.nama_kontrol, no_lot: f.no_lot, level: f.level,
    target_mean: f.target_mean, target_sd: f.target_sd, aktif: f.aktif,
    tgl_expired: d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null }
  try {
    const m = f.id ? await put<Material>(`/qc/material/${f.id}`, isi) : await post<Material>('/qc/material', isi)
    form.value.buka = false
    await muat()
    pilih.value = m.id
  } catch (e) {
    galatForm.value = (e as Error).message
  }
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>QC harian</h1>
      <p>Jalankan bahan kontrol sebelum hasil pasien dikeluarkan. Bila QC pemeriksaan ditolak atau belum diinput hari ini,
        validasi hasil pasien untuk pemeriksaan itu tertahan.</p>
    </header>
    <div class="tata">
      <section class="panel daftar-material">
        <div class="judul"><h2>Bahan kontrol</h2>
          <NButton v-if="sesi.pengguna?.peran === 'ADMIN'" size="small" @click="bukaForm()">Tambah</NButton></div>
        <p v-if="!material.length" class="redup">Belum ada bahan kontrol. Admin menambahkannya di sini.</p>
        <button v-for="m in material" :key="m.id" type="button" class="material" :class="{ aktif: m.id === pilih, mati: !m.aktif }" @click="pilih = m.id">
          <span><strong>{{ m.test_kode }}</strong> {{ m.nama_kontrol }} {{ m.level }}</span>
          <span class="redup kecil">{{ m.alat_nama }} · lot {{ m.no_lot }}</span>
          <span class="status" :class="m.status_hari_ini ?? 'BELUM'">{{ m.status_hari_ini ? NAMA[m.status_hari_ini] : 'Belum hari ini' }}</span>
        </button>
      </section>
      <section v-if="dipilih" class="panel rinci">
        <div class="judul">
          <h2>{{ dipilih.test_nama }} · {{ dipilih.nama_kontrol }} {{ dipilih.level }}</h2>
          <NButton v-if="sesi.pengguna?.peran === 'ADMIN'" size="small" quaternary @click="bukaForm(dipilih)">Ubah bahan</NButton>
        </div>
        <p class="redup">Target {{ Number(dipilih.target_mean) }} ± {{ Number(dipilih.target_sd) }} {{ satuan[dipilih.test_id] ?? '' }}
          <template v-if="dipilih.tgl_expired"> · kedaluwarsa {{ tanggal(dipilih.tgl_expired) }}</template></p>
        <form class="input" @submit.prevent="simpan">
          <label><span>Nilai kontrol</span><NInput v-model:value="nilai" placeholder="mis. 6.3" style="width: 140px"
            :input-props="{ inputmode: 'decimal', 'aria-label': 'Nilai kontrol' }" /></label>
          <label class="lebar"><span>Tindakan (wajib diisi bila mengulang setelah ditolak)</span>
            <NInput v-model:value="tindakan" placeholder="mis. Kalibrasi ulang, kontrol diulang" /></label>
          <NButton type="primary" attr-type="submit" :loading="sibuk" :disabled="!nilai.trim()">Simpan QC</NButton>
        </form>
        <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
        <GrafikLeveyJennings v-if="titik.length" :titik="titik" :satuan="satuan[dipilih.test_id]" />
        <p v-else class="redup">Belum ada hasil QC untuk bahan ini.</p>
        <table v-if="riwayat.length" class="tabel">
          <thead><tr><th>Waktu</th><th class="kanan">Nilai</th><th class="kanan">z</th><th>Status</th><th>Tindakan</th><th>Oleh</th></tr></thead>
          <tbody>
            <tr v-for="q in riwayat.slice(0, 15)" :key="q.id">
              <td>{{ tanggalJam(q.waktu) }}</td>
              <td class="kanan">{{ Number(q.nilai) }}</td>
              <td class="kanan">{{ Number(q.z_score).toFixed(2) }}</td>
              <td><span class="status" :class="q.status">{{ NAMA[q.status] }}<template v-if="q.aturan_westgard"> {{ q.aturan_westgard }}</template></span></td>
              <td>{{ q.tindakan ?? '' }}</td>
              <td>{{ q.user_nama }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
    <NModal v-model:show="form.buka" preset="card" :title="form.id ? 'Ubah bahan kontrol' : 'Tambah bahan kontrol'" style="width: min(520px, 96vw)">
      <NForm label-placement="left" label-width="150" @submit.prevent="simpanForm">
        <NFormItem label="Pemeriksaan" required><NSelect v-model:value="form.test_id" :options="opsiTes" filterable /></NFormItem>
        <NFormItem label="Alat" required><NSelect v-model:value="form.alat_id" :options="opsiAlat" /></NFormItem>
        <NFormItem label="Nama kontrol" required><NInput v-model:value="form.nama_kontrol" /></NFormItem>
        <NFormItem label="No. lot" required><NInput v-model:value="form.no_lot" /></NFormItem>
        <NFormItem label="Level" required><NSelect v-model:value="form.level" :options="['L1', 'L2', 'L3'].map((v) => ({ label: v, value: v }))" /></NFormItem>
        <NFormItem label="Target mean" required><NInput v-model:value="form.target_mean" /></NFormItem>
        <NFormItem label="Target SD" required><NInput v-model:value="form.target_sd" /></NFormItem>
        <NFormItem label="Kedaluwarsa"><NDatePicker v-model:value="form.expired" type="date" clearable format="dd-MM-yyyy" /></NFormItem>
        <NFormItem label="Aktif"><NSwitch v-model:value="form.aktif" /></NFormItem>
        <p v-if="galatForm" class="galat" role="alert">{{ galatForm }}</p>
        <div class="tombol"><NButton @click="form.buka = false">Batal</NButton><NButton type="primary" attr-type="submit">Simpan</NButton></div>
      </NForm>
    </NModal>
  </div>
</template>

<style scoped>
.tata { display: grid; grid-template-columns: 280px 1fr; gap: 1rem; align-items: start; }
.panel { padding: 1rem; }
.judul { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin-bottom: 0.6rem; }
.judul h2 { font-size: 1.05rem; margin: 0; }
.material { display: flex; flex-direction: column; gap: 0.15rem; width: 100%; text-align: left; background: none; border: 1px solid var(--rule);
  border-radius: 4px; padding: 0.55rem 0.7rem; margin-bottom: 0.4rem; font: inherit; color: inherit; cursor: pointer; }
.material.aktif { border-color: var(--steel); box-shadow: inset 3px 0 0 var(--steel); }
.material.mati { opacity: 0.55; }
.kecil { font-size: 0.85rem; }
.status { font-weight: 700; font-size: 0.88rem; }
.status.DITERIMA { color: var(--good); }
.status.PERINGATAN { color: var(--warning-ink); }
.status.DITOLAK { color: var(--critical); }
.status.BELUM { color: var(--ink-3); }
.input { display: flex; gap: 0.8rem; align-items: flex-end; flex-wrap: wrap; margin: 0.6rem 0 1rem; }
.input label span { display: block; font-weight: 700; margin-bottom: 0.3rem; font-size: 0.9rem; }
.input .lebar { flex: 1; min-width: 240px; }
.tabel { width: 100%; border-collapse: collapse; margin-top: 1rem; }
.tabel th, .tabel td { text-align: left; padding: 0.4rem 0.5rem; border-bottom: 1px solid var(--rule-2); }
.kanan { text-align: right !important; font-variant-numeric: tabular-nums; }
.galat { color: var(--critical); }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; }
@media (max-width: 900px) { .tata { grid-template-columns: 1fr; } }
</style>
