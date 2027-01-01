<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { NButton, NInput, NRadioButton, NRadioGroup, NSelect, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { PesanAlat, PesanAlatDetail, StatusAlat } from '@/api/tipe'
import { jam, tanggalJam } from '@/lib/format'
import { keadaan, tampilkanPayload } from '@/lib/alat'
import { useSesi } from '@/stores/sesi'
import { FITUR_KONEKSI_ALAT } from '@/features/koneksi-alat/flag'
import KoneksiAlat from '@/features/koneksi-alat/KoneksiAlat.vue'
import { SUMBER_STATUS_ALAT, useStatusAlat } from '@/features/koneksi-alat/useStatusAlat'

const pesan = useMessage()
const sesi = useSesi()
const bolehTindak = computed(() => sesi.punyaPeran('ADMIN', 'ANALIS'))
const admin = computed(() => sesi.pengguna?.peran === 'ADMIN')

// Flag koneksi alat: banner, saringan pesan, dan daftar alat memakai SATU query /alat/status (satu permintaan per
// 15 detik). Flag mati: pola lama tanpa perubahan.
const sumber = FITUR_KONEKSI_ALAT ? useStatusAlat() : null
if (sumber) provide(SUMBER_STATUS_ALAT, sumber)
const alatLama = ref<StatusAlat[]>([])
const alat = computed<StatusAlat[]>(() => (sumber ? sumber.baris.value : alatLama.value))
const daftar = ref<PesanAlat[]>([])
const tampil = ref<'tindakan' | 'semua'>('tindakan')
const saringAlat = ref<number | null>(null)
const cari = ref('')
const buka = ref<PesanAlatDetail | null>(null)
const catatan = ref('')
const sibuk = ref(false)

const jumlahTindakan = computed(() => alat.value.reduce((n, a) => n + a.perlu_tindakan, 0))
const opsiAlat = computed(() => alat.value.map((a) => ({ label: a.nama, value: a.id })))
const layananMati = computed(() => alat.value.some((a) => a.aktif) && alat.value.every((a) => !a.aktif || !a.layanan_hidup))

async function muatAlat() {
  if (sumber) return // dimuat vue-query (refetchInterval), bukan timer halaman ini
  alatLama.value = await get<StatusAlat[]>('/alat/status', { latar: true })
}
/** Setelah tindakan pada pesan: jumlah "perlu tindakan" per alat berubah, jadi status alat dimuat ulang sekarang. */
async function muatSetelahTindakan() {
  await Promise.all([muat(), sumber?.segarkan()])
}
async function muatPesan() {
  const q = new URLSearchParams()
  if (tampil.value === 'tindakan') q.set('perlu_tindakan', 'true')
  if (saringAlat.value) q.set('alat_id', String(saringAlat.value))
  if (cari.value.trim()) q.set('q', cari.value.trim())
  daftar.value = await get<PesanAlat[]>(`/alat/pesan?${q}`, { latar: true })
}
async function muat() {
  try { await Promise.all([muatAlat(), muatPesan()]) } catch (e) { pesan.error((e as Error).message) }
}
watch([tampil, saringAlat], muatPesan)
let jeda: ReturnType<typeof setInterval> | undefined
onMounted(() => { muat(); jeda = setInterval(muat, 15_000) })
onBeforeUnmount(() => clearInterval(jeda))

function lihatAlat(a: StatusAlat) {
  saringAlat.value = a.id
  tampil.value = a.perlu_tindakan ? 'tindakan' : 'semua'
}

async function bukaPesan(p: PesanAlat) {
  if (buka.value?.id === p.id) { buka.value = null; return }
  catatan.value = ''
  buka.value = await get<PesanAlatDetail>(`/alat/pesan/${p.id}`)
}

async function prosesUlang() {
  if (!buka.value) return
  sibuk.value = true
  try {
    buka.value = await post<PesanAlatDetail>(`/alat/pesan/${buka.value.id}/proses-ulang`, {})
    pesan.success(buka.value.perlu_tindakan ? 'Diproses ulang, masih ada yang perlu ditindaklanjuti.' : 'Diproses ulang, hasil tersimpan.')
    await muatSetelahTindakan()
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    sibuk.value = false
  }
}

async function selesai() {
  if (!buka.value) return
  sibuk.value = true
  try {
    buka.value = await post<PesanAlatDetail>(`/alat/pesan/${buka.value.id}/selesai`, { catatan: catatan.value })
    pesan.success('Pesan ditandai sudah ditangani.')
    await muatSetelahTindakan()
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    sibuk.value = false
  }
}

const NAMA_STATUS: Record<string, string> = { OK: 'Diproses', TIDAK_DIKENAL: 'Barcode tidak dikenal', GAGAL: 'Gagal', BARU: 'Belum diproses' }
const sambungan = (a: StatusAlat) =>
  a.koneksi === 'SERIAL' ? `serial ${a.port ?? ''}` : a.koneksi === 'FOLDER' ? `folder ${a.host ?? ''}`
    : a.koneksi === 'TCP_CLIENT' ? `ke ${a.host ?? ''}:${a.port ?? ''}` : `port ${a.port ?? ''}`
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Alat lab</h1>
      <p>Sambungan analyzer dan pesan hasil yang masuk. Hasil yang tidak bisa disimpan otomatis tidak pernah dibuang: pesannya muncul di sini untuk ditindaklanjuti.</p>
    </header>

    <div v-if="layananMati" class="mati" role="alert">
      <strong>Layanan interfacing tidak berjalan.</strong>
      Hasil dari analyzer tidak akan masuk sampai layanan dinyalakan di server
      (<span class="kode">systemctl start lis-alat</span>, atau <span class="kode">lis alat jalankan</span>).
    </div>

    <!-- Flag koneksi alat: tabel dengan status, form, dan pop-up "Menghubungkan" menggantikan kartu alat. -->
    <KoneksiAlat v-if="FITUR_KONEKSI_ALAT" />
    <p v-else-if="!alat.length" class="redup">Belum ada alat. <RouterLink v-if="admin" :to="{ name: 'master', params: { entitas: 'alat' } }">Tambahkan di Master data</RouterLink></p>
    <section v-else class="kartu-alat">
      <article v-for="a in alat" :key="a.id" class="panel alat" :class="`nada-${keadaan(a).nada}`">
        <div class="baris-atas">
          <h2>{{ a.nama }}</h2>
          <span class="keadaan">{{ keadaan(a).teks }}</span>
        </div>
        <p class="profil">{{ a.profil_nama ?? 'Tanpa profil' }}</p>
        <p class="ket">{{ a.protokol }}, {{ sambungan(a) }}<template v-if="a.bidirectional">, dua arah</template></p>
        <p v-if="a.aktif && a.status_ket" class="ket">{{ a.status_ket }}</p>
        <p v-if="a.jumlah_mapping === 0" class="peringatan">
          Mapping kode belum diisi, hasil tidak akan tersimpan.
          <RouterLink v-if="admin" :to="{ name: 'master', params: { entitas: 'alat' } }">Isi mapping</RouterLink>
        </p>
        <p v-if="a.aktif && a.koneksi === 'TCP_SERVER' && !a.ip_diizinkan" class="peringatan">
          Port menerima sambungan dari komputer mana pun. Batasi ke IP alat di master Alat.
        </p>
        <p v-else-if="a.koneksi === 'TCP_SERVER'" class="ket">Hanya dari {{ a.ip_diizinkan }}</p>
        <div class="baris-bawah">
          <span class="redup">Hasil terakhir {{ a.pesan_terakhir ? tanggalJam(a.pesan_terakhir) : 'belum ada' }}</span>
          <button type="button" class="tautan-pesan" :class="{ ada: a.perlu_tindakan }" @click="lihatAlat(a)">
            {{ a.perlu_tindakan ? `${a.perlu_tindakan} perlu tindakan` : 'Lihat pesan' }}
          </button>
        </div>
      </article>
    </section>

    <div class="judul-daftar">
      <h2>Pesan</h2>
      <NRadioGroup v-model:value="tampil" size="small">
        <NRadioButton value="tindakan">Perlu tindakan ({{ jumlahTindakan }})</NRadioButton>
        <NRadioButton value="semua">Semua pesan</NRadioButton>
      </NRadioGroup>
      <NSelect v-model:value="saringAlat" :options="opsiAlat" clearable placeholder="Semua alat" size="small" style="width: 200px" />
      <NInput v-model:value="cari" size="small" placeholder="Cari barcode atau isi ringkasan" clearable style="width: 260px"
              @keyup.enter="muatPesan" @clear="cari = ''; muatPesan()" />
    </div>

    <p v-if="!daftar.length" class="redup">
      {{ tampil === 'tindakan' ? 'Tidak ada pesan yang perlu ditindaklanjuti.' : 'Belum ada pesan dari alat.' }}
    </p>
    <table v-else class="panel tabel">
      <thead><tr><th>Waktu</th><th>Alat</th><th>Arah</th><th>Barcode</th><th>Status</th><th>Ringkasan</th></tr></thead>
      <tbody>
        <template v-for="p in daftar" :key="p.id">
          <tr class="baris" :class="{ terbuka: buka?.id === p.id, tindakan: p.perlu_tindakan && !p.ditangani_at }" tabindex="0"
              @click="bukaPesan(p)" @keyup.enter="bukaPesan(p)">
            <td>{{ tanggalJam(p.waktu) }}</td>
            <td>{{ p.alat_nama }}</td>
            <td>{{ p.arah === 'IN' ? 'Masuk' : 'Balasan' }}</td>
            <td class="kode">{{ p.barcode ?? '–' }}</td>
            <td>
              <span class="status" :class="p.perlu_tindakan && !p.ditangani_at ? 'buruk' : ''">{{ NAMA_STATUS[p.status_parse] ?? p.status_parse }}</span>
              <span v-if="p.ditangani_at" class="redup"> · ditangani</span>
            </td>
            <td class="ringkasan">{{ p.error_msg ?? '' }}</td>
          </tr>
          <tr v-if="buka?.id === p.id" class="rinci">
            <td colspan="6">
              <div class="isi-rinci">
                <div class="kiri">
                  <template v-if="buka.rincian?.length">
                    <section v-for="(r, i) in buka.rincian" :key="i" class="spesimen">
                      <h3>
                        <span class="kode">{{ r.barcode ?? '(tanpa barcode)' }}</span>
                        <template v-if="r.order_id">
                          · order <RouterLink :to="{ name: 'hasil-order', params: { id: r.order_id } }">{{ r.no_lab }}</RouterLink>
                        </template>
                        <template v-else-if="r.status === 'TIDAK_DIKENAL'"> · tidak cocok dengan order mana pun</template>
                      </h3>
                      <p v-if="r.status === 'TIDAK_DIKENAL'" class="saran">
                        Periksa label tabung. Bila order belum didaftarkan, daftarkan dulu lalu proses ulang pesan ini.
                        Nomor yang dikirim alat: <span class="kode">{{ r.kandidat.join(', ') || '–' }}</span>
                      </p>
                      <p v-if="r.galat" class="saran buruk">Gagal: {{ r.galat }}</p>
                      <ul v-if="r.tersimpan.length" class="tersimpan">
                        <li v-for="t in r.tersimpan" :key="t.test">
                          <strong>{{ t.test }}</strong> {{ t.nilai }}
                          <span v-if="t.flag" class="flag" :class="`flag-${t.flag}`">{{ t.flag }}</span>
                          <span v-if="t.berubah" class="redup"> (nilai diganti)</span>
                        </li>
                      </ul>
                      <ul v-if="r.dilewati.length" class="dilewati">
                        <li v-for="(d, j) in r.dilewati" :key="j" :class="{ tindakan: d.tindakan }">
                          <span class="kode">{{ d.kode }}</span> {{ d.alasan }}
                        </li>
                      </ul>
                      <p v-if="r.diabaikan" class="redup">{{ r.diabaikan }} baris non-hasil (mode sampel, histogram) dilewati.</p>
                    </section>
                  </template>
                  <p v-else class="redup">{{ buka.error_msg ?? 'Tidak ada rincian.' }}</p>

                  <div v-if="buka.ditangani_at" class="ditangani">
                    Ditangani {{ buka.ditangani_oleh_nama }}, {{ tanggalJam(buka.ditangani_at) }}: {{ buka.catatan_tindakan }}
                  </div>
                  <div v-if="bolehTindak && buka.arah === 'IN'" class="aksi">
                    <NButton size="small" :loading="sibuk" @click="prosesUlang">Proses ulang</NButton>
                    <template v-if="buka.perlu_tindakan && !buka.ditangani_at">
                      <NInput v-model:value="catatan" size="small" placeholder="Apa yang sudah dilakukan, mis. sampel QC, bukan pasien"
                              style="max-width: 360px" />
                      <NButton size="small" type="primary" :disabled="!catatan.trim()" :loading="sibuk" @click="selesai">Tandai sudah ditangani</NButton>
                    </template>
                  </div>
                </div>
                <div class="kanan">
                  <h3>Pesan mentah <span class="redup">diterima {{ jam(buka.waktu) }}</span></h3>
                  <pre class="mentah">{{ tampilkanPayload(buka.payload) }}</pre>
                </div>
              </div>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.mati { background: var(--critical-bg); border-left: 4px solid var(--critical); color: var(--critical); padding: 0.7rem 1rem; margin-bottom: 1rem; }
/* T-11: perintah disalin apa adanya ke terminal, jadi tidak boleh terbelah ke dua baris. */
.mati .kode { color: var(--ink); white-space: nowrap; }

.kartu-alat { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 0.8rem; }
.alat { padding: 0.8rem 1rem; display: flex; flex-direction: column; gap: 0.2rem; border-top: 4px solid var(--rule); }
.alat p { margin: 0; }
.baris-atas { display: flex; justify-content: space-between; align-items: baseline; gap: 0.6rem; }
.baris-atas h2 { font-size: 1.02rem; }
.keadaan { font-weight: 700; font-size: 0.86rem; white-space: nowrap; }
.nada-baik { border-top-color: var(--good); } .nada-baik .keadaan { color: var(--good); }
.nada-netral { border-top-color: var(--steel); } .nada-netral .keadaan { color: var(--steel); }
.nada-awas { border-top-color: var(--warning); } .nada-awas .keadaan { color: var(--warning-ink); }
.nada-buruk { border-top-color: var(--critical); } .nada-buruk .keadaan { color: var(--critical); }
.nada-mati { opacity: 0.7; } .nada-mati .keadaan { color: var(--ink-3); }
.profil { color: var(--ink-2); font-size: 0.88rem; }
.ket { color: var(--ink-3); font-size: 0.84rem; overflow-wrap: anywhere; }
.peringatan { color: var(--warning-ink); background: var(--warning-bg); padding: 0.3rem 0.5rem; border-radius: 4px; font-size: 0.86rem; margin-top: 0.3rem !important; }
.baris-bawah { display: flex; justify-content: space-between; align-items: center; margin-top: 0.5rem; font-size: 0.84rem; gap: 0.5rem; }
.tautan-pesan { background: none; border: 0; padding: 0; color: var(--steel); cursor: pointer; font: inherit; text-decoration: underline; }
.tautan-pesan.ada { color: var(--critical); font-weight: 700; }

.judul-daftar { display: flex; align-items: center; gap: 0.8rem; margin: 1.6rem 0 0.6rem; flex-wrap: wrap; }
.judul-daftar h2 { margin-right: 0.4rem; }
.tabel { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.92rem; }
.tabel th { text-align: left; padding: 0.5rem 0.7rem; border-bottom: 1px solid var(--rule); background: var(--page); }
.tabel td { padding: 0.45rem 0.7rem; border-bottom: 1px solid var(--rule-2); vertical-align: top; }
.baris { cursor: pointer; }
.baris:hover, .baris.terbuka { background: var(--steel-bg); }
.baris.tindakan td:first-child { box-shadow: inset 3px 0 0 var(--critical); }
.status.buruk { color: var(--critical); font-weight: 700; }
.ringkasan { color: var(--ink-2); max-width: 520px; }
.rinci > td { background: #fbfcfc; padding: 0.9rem 1rem; }
.isi-rinci { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.2rem; }
.isi-rinci h3 { font-size: 0.95rem; margin-bottom: 0.4rem; }
.spesimen + .spesimen { margin-top: 0.9rem; }
.spesimen ul { margin: 0.2rem 0 0.4rem; padding-left: 1.1rem; }
.tersimpan li { margin: 0.1rem 0; }
.dilewati li { color: var(--ink-3); }
.dilewati li.tindakan { color: var(--critical); font-weight: 700; }
.saran { margin: 0.2rem 0 0.4rem; color: var(--ink-2); }
.saran.buruk { color: var(--critical); }
.ditangani { margin-top: 0.6rem; padding: 0.4rem 0.6rem; background: var(--good-bg); border-radius: 4px; }
.aksi { display: flex; gap: 0.5rem; align-items: center; margin-top: 0.8rem; flex-wrap: wrap; }
.mentah { margin: 0; font-family: var(--mono); font-size: 0.8rem; background: var(--surface); border: 1px solid var(--rule);
  border-radius: 4px; padding: 0.6rem; max-height: 340px; overflow: auto; white-space: pre; }
@media (max-width: 960px) { .isi-rinci { grid-template-columns: 1fr; } }
</style>
