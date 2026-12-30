<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { NButton, NInput, NModal, useDialog, useMessage } from 'naive-ui'
import { GalatApi, get, post } from '@/api/client'
import type { HasilBaris, OrderDetail } from '@/api/tipe'
import { NAMA_STATUS_HASIL, NAMA_STATUS_ORDER, tanggal, tanggalJam } from '@/lib/format'
import { berikutnya, bisaDiisi } from '@/lib/navigasiKeyboard'
import { useSesi } from '@/stores/sesi'
import LaporKritisDialog, { type LaporKritis } from '@/components/LaporKritisDialog.vue'
import RiwayatDialog from '@/components/RiwayatDialog.vue'
import { FITUR_KRITIS_WA } from '@/features/critical/flag'

/** Panel baca-saja catatan dokter dari validasi WhatsApp; hanya dimuat bila fitur menyala. */
const DoctorNotesPanel = FITUR_KRITIS_WA
  ? defineAsyncComponent(() => import('@/features/validation/lab/DoctorNotesPanel.vue'))
  : null

const props = defineProps<{ id: string }>()
const router = useRouter()
const pesan = useMessage()
const sesi = useSesi()
const bolehInput = computed(() => sesi.punyaPeran('ANALIS', 'DOKTER_PK'))
const dokter = computed(() => sesi.punyaPeran('DOKTER_PK'))

const order = ref<OrderDetail | null>(null)
const baris = ref<HasilBaris[]>([])
const ubah = ref<Record<number, string>>({})
const sibuk = ref(false)
const galat = ref('')
const masukan = ref<Record<number, HTMLInputElement | HTMLSelectElement>>({})

const KRITIS = ['LL', 'HH']
const kelompok = computed(() => {
  const m = new Map<string, HasilBaris[]>()
  for (const b of baris.value) m.set(b.kategori, [...(m.get(b.kategori) ?? []), b])
  return [...m.entries()]
})
const awal = (b: HasilBaris) => b.nilai ?? ''
const berubah = computed(() => baris.value.filter((b) => b.id in ubah.value && ubah.value[b.id].trim() !== awal(b)))
const draf = computed(() => baris.value.filter((b) => b.status === 'DRAFT'))
const terverifikasi = computed(() => baris.value.filter((b) => b.status === 'VERIFIKASI'))
const adaValid = computed(() => baris.value.some((b) => b.status === 'VALIDASI'))
const kritisBelum = (b: HasilBaris) => !!b.flag && KRITIS.includes(b.flag) && !b.kritis_dilaporkan
const bisaKetik = (b: HasilBaris) => bolehInput.value && bisaDiisi(b) && order.value?.status !== 'BATAL'

function terapkan(data: HasilBaris[]) {
  baris.value = data
  ubah.value = {}
}

async function muat() {
  try {
    const [o, h] = await Promise.all([get<OrderDetail>(`/order/${props.id}`), get<HasilBaris[]>(`/hasil/order/${props.id}`)])
    order.value = o
    terapkan(h)
    await nextTick()
    const kosong = baris.value.find((b) => bisaKetik(b) && b.status === 'KOSONG')
    if (kosong) masukan.value[kosong.id]?.focus()
  } catch (e) {
    galat.value = (e as Error).message
  }
}
onMounted(muat)

function nilaiTampil(b: HasilBaris) {
  return b.id in ubah.value ? ubah.value[b.id] : awal(b)
}

function enter(i: number) {
  const n = berikutnya(baris.value.map((b) => (bisaKetik(b) ? b : { tipe_hasil: 'HITUNG', status: b.status })), i)
  if (n == null) document.getElementById('tombol-simpan')?.focus()
  else { const el = masukan.value[baris.value[n].id]; el?.focus(); if (el instanceof HTMLInputElement) el.select() }
}

// --- Simpan, dengan alasan bila backend memintanya ---
const alasanBuka = ref(false)
const alasan = ref('')
const alasanKode = ref<string[]>([])

const dialog = useDialog()
/** Kode pemeriksaan yang nilainya di luar batas mustahil dan sudah dikonfirmasi benar (temuan audit T11). */
const dikonfirmasi = ref<string[]>([])
const tanya = (judul: string, isi: string, ya: string) => new Promise<boolean>((selesai) => {
  dialog.warning({ title: judul, content: isi, positiveText: ya, negativeText: 'Periksa lagi',
    onPositiveClick: () => selesai(true), onNegativeClick: () => selesai(false), onClose: () => selesai(false), onMaskClick: () => selesai(false) })
})

async function simpan(denganAlasan?: string) {
  if (!berubah.value.length) return
  sibuk.value = true
  try {
    const entri = berubah.value.map((b) => ({ hasil_id: b.id, nilai: ubah.value[b.id].trim() || null, ...(denganAlasan ? { alasan: denganAlasan } : {}),
      ...(dikonfirmasi.value.includes(b.kode) ? { konfirmasi: true } : {}) }))
    terapkan(await post<HasilBaris[]>(`/hasil/order/${props.id}`, { entri }))
    alasanBuka.value = false
    dikonfirmasi.value = []
    pesan.success(`${entri.length} hasil disimpan.`)
  } catch (e) {
    if (e instanceof GalatApi && e.kode === 'KONFIRMASI_NILAI') {
      sibuk.value = false
      if (await tanya('Nilai di luar batas yang mungkin', e.message, 'Nilai sudah benar, simpan')) {
        dikonfirmasi.value = [...dikonfirmasi.value, ...((e.ekstra.kode_tes as string[]) ?? [])]
        await simpan(denganAlasan)
      }
    } else if (e instanceof GalatApi && e.kode === 'ALASAN_WAJIB') {
      alasanKode.value = (e.ekstra.kode_tes as string[]) ?? []
      alasan.value = ''
      alasanBuka.value = true
    } else pesan.error((e as Error).message)
  } finally {
    sibuk.value = false
  }
}

// --- Verifikasi / validasi seluruh baris yang siap ---
async function aksiMassal(jalur: 'verifikasi' | 'validasi', daftar: HasilBaris[], kata: string, deltaDitinjau = false) {
  if (berubah.value.length) { pesan.warning('Simpan dulu perubahan nilai sebelum ' + kata + '.'); return }
  sibuk.value = true
  try {
    terapkan(await post<HasilBaris[]>(`/hasil/${jalur}`, { hasil_ids: daftar.map((b) => b.id), ...(deltaDitinjau ? { delta_ditinjau: true } : {}) }))
    pesan.success(`${daftar.length} hasil ${jalur === 'verifikasi' ? 'diverifikasi' : 'divalidasi'}.`)
    order.value = await get<OrderDetail>(`/order/${props.id}`)
  } catch (e) {
    if (e instanceof GalatApi && e.kode === 'DELTA_CHECK') {
      sibuk.value = false
      if (await tanya('Delta check', `${e.message} Pastikan sampel milik pasien yang benar dan perubahan sesuai kondisi klinis.`, 'Sudah ditinjau, verifikasi'))
        await aksiMassal(jalur, daftar, kata, true)
    } else pesan.error((e as Error).message)
  } finally {
    sibuk.value = false
  }
}

// --- Lapor nilai kritis (juga dipakai saat koreksi menghasilkan nilai kritis) ---
const lapor = ref<{ buka: boolean; b: HasilBaris | null; untukKoreksi: boolean }>({ buka: false, b: null, untukKoreksi: false })
function bukaLapor(b: HasilBaris, untukKoreksi = false) { lapor.value = { buka: true, b, untukKoreksi } }
async function simpanLapor(data: LaporKritis) {
  const b = lapor.value.b!
  if (lapor.value.untukKoreksi) { await kirimKoreksi(data); return }
  sibuk.value = true
  try {
    terapkan(await post<HasilBaris[]>(`/hasil/${b.id}/lapor-kritis`, data))
    lapor.value.buka = false
    pesan.success(`Laporan nilai kritis ${b.kode} disimpan.`)
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    sibuk.value = false
  }
}

// --- Kembalikan (dokter) ---
const kembali = ref<{ buka: boolean; b: HasilBaris | null; alasan: string }>({ buka: false, b: null, alasan: '' })
async function kirimKembali() {
  sibuk.value = true
  try {
    terapkan(await post<HasilBaris[]>(`/hasil/${kembali.value.b!.id}/kembalikan`, { alasan: kembali.value.alasan.trim() }))
    pesan.success(`${kembali.value.b!.kode} dikembalikan ke analis.`)
    kembali.value.buka = false
    order.value = await get<OrderDetail>(`/order/${props.id}`)
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    sibuk.value = false
  }
  return false
}

// --- Koreksi setelah validasi (dokter) ---
const koreksi = ref<{ buka: boolean; b: HasilBaris | null; nilai: string; alasan: string }>({ buka: false, b: null, nilai: '', alasan: '' })
async function kirimKoreksi(laporan?: LaporKritis) {
  const k = koreksi.value
  sibuk.value = true
  try {
    terapkan(await post<HasilBaris[]>(`/hasil/${k.b!.id}/koreksi`, { nilai: k.nilai.trim(), alasan: k.alasan.trim(), lapor: laporan ?? null }))
    pesan.success(`${k.b!.kode} dikoreksi. Cetakan berikutnya ditandai revisi.`)
    koreksi.value.buka = false
    lapor.value.buka = false
  } catch (e) {
    if (e instanceof GalatApi && e.kode === 'KRITIS_BELUM_DILAPOR' && !laporan) bukaLapor(k.b!, true)
    else pesan.error((e as Error).message)
  } finally {
    sibuk.value = false
  }
  return false
}

const riwayat = ref<{ buka: boolean; b: HasilBaris | null }>({ buka: false, b: null })

onBeforeRouteLeave(() => !berubah.value.length || window.confirm('Ada nilai yang belum disimpan. Tinggalkan halaman ini?'))
const cetak = () => window.open(router.resolve({ name: 'cetak-hasil', params: { id: props.id } }).href, '_blank')
const satuanTeks = (b: HasilBaris) => b.satuan ?? ''
</script>

<template>
  <div>
    <p v-if="galat" class="galat">{{ galat }}</p>
    <template v-if="order">
      <header class="kepala">
        <div>
          <h1>
            <span v-if="order.prioritas === 'CITO'" class="cito">CITO</span>
            {{ order.pasien.nama }}
          </h1>
          <p>
            <span class="kode">{{ order.no_lab }}</span>, {{ order.pasien.no_rm }}, {{ order.pasien.jk === 'L' ? 'laki-laki' : 'perempuan' }}
            {{ order.pasien.umur }} (lahir {{ tanggal(order.pasien.tgl_lahir) }})
          </p>
          <p class="redup">
            {{ order.dokter?.nama ?? 'Tanpa dokter pengirim' }}<template v-if="order.unit">, {{ order.unit.nama }}</template>.
            Order {{ tanggalJam(order.tgl_order) }}.
            <template v-if="order.diagnosa_klinis">Diagnosa: {{ order.diagnosa_klinis }}.</template>
          </p>
        </div>
        <div class="status-order">
          <span>{{ NAMA_STATUS_ORDER[order.status] ?? order.status }}</span>
          <NButton quaternary size="small" @click="router.push({ name: 'order-detail', params: { id: order.id } })">Detail order</NButton>
          <NButton v-if="adaValid" size="small" @click="cetak">Cetak hasil</NButton>
        </div>
      </header>

      <component :is="DoctorNotesPanel" v-if="DoctorNotesPanel" :order-id="order.id" />

      <section v-for="[kat, isi] in kelompok" :key="kat" class="panel blok">
        <h2>{{ kat }}</h2>
        <table class="hasil">
          <thead>
            <tr><th class="k-tes">Pemeriksaan</th><th class="k-nilai">Hasil</th><th class="k-flag">Flag</th><th class="k-rujukan">Rujukan</th>
              <th class="k-satuan">Satuan</th><th class="k-sebelum">Sebelumnya</th><th class="k-status">Status</th><th class="k-aksi"></th></tr>
          </thead>
          <tbody>
            <tr v-for="b in isi" :key="b.id" :class="{ 'baris-kritis': kritisBelum(b), diubah: berubah.includes(b) }">
              <td>
                <strong>{{ b.nama }}</strong> <span class="redup kode">{{ b.kode }}</span>
                <span v-if="b.tipe_hasil === 'HITUNG'" class="redup"> (dihitung)</span>
              </td>
              <td>
                <template v-if="bisaKetik(b)">
                  <select v-if="b.tipe_hasil === 'PILIHAN'" :ref="(el) => { if (el) masukan[b.id] = el as HTMLSelectElement }"
                    class="isian" :value="nilaiTampil(b)" :aria-label="`Hasil ${b.nama}`"
                    @change="ubah[b.id] = ($event.target as HTMLSelectElement).value" @keydown.enter.prevent="enter(baris.indexOf(b))">
                    <option value=""></option>
                    <option v-for="p in b.pilihan" :key="p" :value="p">{{ p }}</option>
                  </select>
                  <input v-else :ref="(el) => { if (el) masukan[b.id] = el as HTMLInputElement }" class="isian" type="text"
                    :inputmode="b.tipe_hasil === 'NUMERIK' ? 'decimal' : 'text'" autocomplete="off" :value="nilaiTampil(b)"
                    :aria-label="`Hasil ${b.nama}`" maxlength="100"
                    @input="ubah[b.id] = ($event.target as HTMLInputElement).value" @keydown.enter.prevent="enter(baris.indexOf(b))" />
                </template>
                <span v-else class="nilai-kunci">{{ b.nilai ?? '' }}</span>
              </td>
              <td><span v-if="b.flag" class="flag" :class="`flag-${b.flag}`">{{ b.flag }}</span></td>
              <td>{{ b.rujukan_teks ?? '' }}</td>
              <td>{{ satuanTeks(b) }}</td>
              <td class="redup">
                <template v-if="b.sebelumnya">
                  <span v-if="b.delta" class="delta" title="Berubah jauh dari hasil sebelumnya (delta check)">Δ</span>
                  {{ b.sebelumnya.nilai }} <span v-if="b.sebelumnya.flag && b.sebelumnya.flag !== 'N'" class="flag" :class="`flag-${b.sebelumnya.flag}`">{{ b.sebelumnya.flag }}</span>
                  <br /><small>{{ tanggal(b.sebelumnya.waktu) }}</small>
                </template>
              </td>
              <td>
                {{ NAMA_STATUS_HASIL[b.status] }}
                <span v-if="b.revisi" class="revisi">revisi {{ b.revisi }}</span>
                <small v-if="b.sumber === 'ALAT'" class="redup"> dari alat</small>
                <span v-if="b.lewat_stabilitas" class="stabil" title="Sampel diperiksa setelah batas stabilitasnya lewat. Tinjau sebelum verifikasi.">lewat stabilitas</span>
              </td>
              <td class="k-aksi">
                <NButton v-if="kritisBelum(b) && bolehInput" size="tiny" type="error" @click="bukaLapor(b)">Lapor nilai kritis</NButton>
                <span v-else-if="kritisBelum(b)" class="kritis-belum">kritis belum dilapor</span>
                <span v-else-if="b.flag && KRITIS.includes(b.flag)" class="redup">kritis dilapor</span>
                <NButton v-if="dokter && b.status === 'VERIFIKASI'" size="tiny" quaternary @click="kembali = { buka: true, b, alasan: '' }">Kembalikan</NButton>
                <NButton v-if="dokter && b.status === 'VALIDASI' && b.tipe_hasil !== 'HITUNG'" size="tiny" quaternary
                  @click="koreksi = { buka: true, b, nilai: b.nilai ?? '', alasan: '' }">Koreksi</NButton>
                <NButton size="tiny" quaternary @click="riwayat = { buka: true, b }">Riwayat</NButton>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <footer v-if="bolehInput" class="aksi panel">
        <span class="redup">Enter pindah ke hasil berikutnya. Angka desimal boleh pakai koma.</span>
        <div class="tombol">
          <NButton id="tombol-simpan" type="primary" :disabled="!berubah.length" :loading="sibuk" @click="simpan()">
            Simpan{{ berubah.length ? ` ${berubah.length} hasil` : '' }}
          </NButton>
          <NButton :disabled="!draf.length || sibuk" @click="aksiMassal('verifikasi', draf, 'verifikasi')">
            Verifikasi{{ draf.length ? ` ${draf.length} hasil` : '' }}
          </NButton>
          <NButton v-if="dokter" type="primary" ghost :disabled="!terverifikasi.length || sibuk"
            @click="aksiMassal('validasi', terverifikasi, 'validasi')">
            Validasi{{ terverifikasi.length ? ` ${terverifikasi.length} hasil` : '' }}
          </NButton>
        </div>
      </footer>
    </template>

    <NModal v-model:show="alasanBuka" preset="dialog" type="warning" title="Alasan perubahan" positive-text="Simpan" negative-text="Batal"
      :loading="sibuk" :positive-button-props="{ disabled: !alasan.trim() }" @positive-click="() => { simpan(alasan.trim()); return false }">
      <p>Nilai {{ alasanKode.join(', ') }} berasal dari alat atau diisi analis lain. Tulis alasan perubahannya.</p>
      <NInput v-model:value="alasan" type="textarea" :autosize="{ minRows: 2 }" maxlength="255" placeholder="Misalnya: diulang, sampel diencerkan" />
    </NModal>

    <NModal v-model:show="kembali.buka" preset="dialog" type="warning" :title="`Kembalikan ${kembali.b?.kode ?? ''} ke analis`"
      positive-text="Kembalikan" negative-text="Batal" :loading="sibuk" :positive-button-props="{ disabled: !kembali.alasan.trim() }"
      @positive-click="kirimKembali">
      <p>Hasil kembali berstatus draf dan perlu diverifikasi ulang.</p>
      <NInput v-model:value="kembali.alasan" type="textarea" :autosize="{ minRows: 2 }" maxlength="255" placeholder="Alasan, misalnya: mohon diulang" />
    </NModal>

    <NModal v-model:show="koreksi.buka" preset="dialog" type="warning" :title="`Koreksi ${koreksi.b?.nama ?? ''}`"
      positive-text="Simpan koreksi" negative-text="Batal" :loading="sibuk"
      :positive-button-props="{ disabled: !koreksi.nilai.trim() || !koreksi.alasan.trim() }" @positive-click="() => kirimKoreksi()">
      <p>Hasil sudah divalidasi. Koreksi dicatat di riwayat, dan cetakan berikutnya ditandai revisi.</p>
      <div class="isian-koreksi">
        <label>Nilai baru <span class="redup">(sekarang {{ koreksi.b?.nilai }} {{ koreksi.b?.satuan ?? '' }})</span>
          <NInput v-model:value="koreksi.nilai" maxlength="100" /></label>
        <label>Alasan<NInput v-model:value="koreksi.alasan" type="textarea" :autosize="{ minRows: 2 }" maxlength="255" /></label>
      </div>
    </NModal>

    <LaporKritisDialog v-model:show="lapor.buka" :sibuk="sibuk" @simpan="simpanLapor"
      :keterangan="lapor.b ? `${lapor.b.nama}: ${lapor.untukKoreksi ? koreksi.nilai : lapor.b.nilai} ${lapor.b.satuan ?? ''}${lapor.untukKoreksi ? ' (nilai koreksi)' : ` (${lapor.b.flag})`}` : ''" />
    <RiwayatDialog v-model:show="riwayat.buka" :hasil-id="riwayat.b?.id ?? null" :judul="riwayat.b?.nama ?? ''" />
  </div>
</template>

<style scoped>
.kepala { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-start; margin-bottom: 1rem; flex-wrap: wrap; }
.kepala h1 { margin: 0 0 0.25rem; display: flex; gap: 0.6rem; align-items: baseline; }
.kepala p { margin: 0.1rem 0; }
.status-order { display: flex; gap: 0.4rem; align-items: center; }
.status-order > span { font-weight: 700; margin-right: 0.4rem; }
.blok { padding: 0.8rem 1rem; margin-bottom: 1rem; }
.blok h2 { font-size: 1.05rem; margin: 0 0 0.4rem; }
.hasil { width: 100%; border-collapse: collapse; table-layout: fixed; }
.hasil th { text-align: left; font-weight: 700; font-size: 0.88rem; color: var(--ink-2); padding: 0.4rem 0.5rem; border-bottom: 1px solid var(--rule); }
.hasil td { padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--rule-2); vertical-align: middle; }
.k-tes { width: 22%; }
.k-rujukan { width: 11%; }
.k-satuan { width: 9%; }
.k-sebelum { width: 11%; }
.stabil { display: inline-block; background: var(--warning-bg); color: var(--warning-ink); font-size: 0.78rem; font-weight: 700; padding: 0 0.3rem; border-radius: 3px; margin-left: 0.2rem; }
.delta { display: inline-block; background: var(--warning); color: var(--ink); font-weight: 900; padding: 0 0.3rem; border-radius: 3px; margin-right: 0.2rem; }
.k-status { width: 12%; }
.k-nilai { width: 150px; }
.k-flag { width: 56px; }
.k-aksi { text-align: right; white-space: nowrap; width: 24%; }
.isian { width: 130px; font: inherit; font-variant-numeric: tabular-nums; padding: 0.3rem 0.5rem; border: 1px solid #b8c4c1; border-radius: 4px; background: #fff; color: var(--ink); }
.isian:focus { border-color: var(--steel); outline: 2px solid #b9d3e6; outline-offset: 0; }
.diubah .isian { background: #fffbea; border-color: var(--warning); }
.nilai-kunci { font-weight: 700; font-variant-numeric: tabular-nums; padding-left: 0.5rem; }
.baris-kritis td:first-child { box-shadow: inset 4px 0 0 var(--critical); }
.revisi { display: inline-block; margin-left: 0.3rem; padding: 0 0.35rem; border-radius: 3px; background: var(--steel-bg); color: var(--steel); font-size: 0.8rem; font-weight: 700; }
.kritis-belum { color: var(--critical); font-weight: 700; font-size: 0.8rem; white-space: nowrap; }
.k-aksi .redup { font-size: 0.8rem; white-space: nowrap; }
.aksi { position: sticky; bottom: 0; display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 0.7rem 1rem; flex-wrap: wrap;
  box-shadow: 0 -6px 14px rgba(29, 43, 42, 0.06); }
.tombol { display: flex; gap: 0.5rem; }
.isian-koreksi { display: grid; gap: 0.7rem; }
.isian-koreksi label { display: grid; gap: 0.25rem; font-size: 0.9rem; }
.galat { color: var(--critical); }
</style>
