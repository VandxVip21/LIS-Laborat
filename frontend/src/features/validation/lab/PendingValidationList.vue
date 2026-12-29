<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { NButton } from 'naive-ui'
import { History, Phone, Siren } from 'lucide-vue-next'
import { PERAN_ALARM } from '@/features/critical/flag'
import { KUNCI_PERMINTAAN_VALIDASI, usePendingValidations } from '@/hooks/usePendingValidations'
import { jam } from '@/lib/format'
import { useSesi } from '@/stores/sesi'
import { NAMA_PERINTAH } from '../balasan'
import { lamaMenunggu, urutkanPermintaan } from './logika'
import ResendActions from './ResendActions.vue'
import WaLogsDrawer from './WaLogsDrawer.vue'
import WaStatusBadge from './WaStatusBadge.vue'

/**
 * Hasil yang menunggu validasi Dokter PK lewat WhatsApp, dengan status kirim dan balasan dokter per hasil.
 * Gagal kirim paling atas. Keputusan hanya datang dari balasan WhatsApp dokter: tidak ada tombol setujui di sini.
 */
const { data, galat, memuat } = usePendingValidations()
const daftar = computed(() => urutkanPermintaan(data.value))
const jumlahGagal = computed(() => data.value.filter((p) => p.wa_status === 'failed').length)
const jumlahTidakDikenali = computed(() => data.value.filter((p) => p.wa_status === 'reply_unrecognized').length)

// Tombol demo "Simulasikan balasan dokter": hanya mode mock, tidak dimuat di build lain.
const SimulasiBalasan = import.meta.env.MODE === 'mock'
  ? defineAsyncComponent(() => import('@/features/validation/SimulasiBalasan.vue'))
  : null
const pilihanSimulasi = computed(() => data.value.map((p) => ({ id: p.id, label: `${p.patient_name} (${p.doctor_name})` })))
const qc = useQueryClient()
const segarkan = () => qc.invalidateQueries({ queryKey: [...KUNCI_PERMINTAAN_VALIDASI] })
// Kirim ulang hanya untuk Analis dan Koordinator (Koordinator mewarisi Analis). Peran lain hanya melihat status,
// riwayat, dan arahan telepon; tombolnya tidak dirender sama sekali.
const sesi = useSesi()
const bolehKirim = computed(() => sesi.punyaPeran(...PERAN_ALARM))

// Simpan id, bukan salinan baris: drawer ikut menampilkan status terbaru setelah polling atau kirim ulang.
const dipilihId = ref<number | null>(null)
const dipilih = computed(() => data.value.find((p) => p.id === dipilihId.value) ?? null)

/** Batas eskalasi dari API (setelan batas_lapor_kritis_menit); frontend hanya membandingkan dengan jam sekarang. */
const lewat = (iso: string) => Date.parse(iso) <= Date.now()
</script>

<template>
  <section class="panel validasi-wa" aria-labelledby="judul-validasi-wa">
    <header class="kepala">
      <h2 id="judul-validasi-wa">Validasi dokter lewat WhatsApp</h2>
      <p v-if="!galat" class="redup">
        {{ data.length }} permintaan<template v-if="jumlahGagal">,
          <strong class="teks-kritis">{{ jumlahGagal }} gagal terkirim</strong></template><template v-if="jumlahTidakDikenali">,
          <strong class="teks-kuning">{{ jumlahTidakDikenali }} balasan tidak dikenali</strong></template>. Diperbarui tiap 15 detik.
      </p>
    </header>
    <component :is="SimulasiBalasan" v-if="SimulasiBalasan && data.length" :pilihan="pilihanSimulasi" class="demo" @terkirim="segarkan" />

    <p v-if="galat" class="teks-kritis" role="alert">Status WhatsApp gagal dimuat: {{ galat }}</p>
    <p v-else-if="!memuat && !daftar.length" class="kosong">Tidak ada hasil yang menunggu validasi dokter lewat WhatsApp.</p>

    <div v-if="daftar.length" class="gulir">
      <table class="tabel">
        <thead>
          <tr>
            <th class="k-pasien">Pasien</th><th class="k-status">Status WhatsApp</th><th class="k-dokter">Dokter tujuan</th>
            <th class="k-balasan">Balasan dokter</th><th>Menunggu</th><th class="k-aksi"><span class="sr">Aksi</span></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="p in daftar" :key="p.id">
            <tr :class="{ gagal: p.wa_status === 'failed', 'tidak-dikenali': p.wa_status === 'reply_unrecognized' }" :data-id="p.id">
              <td>
                <strong>{{ p.patient_name }}</strong>
                <span v-if="p.priority === 'critical'" class="tag-kritis"><Siren :size="13" aria-hidden="true" />KRITIS</span>
                <small class="sub"><span class="kode">{{ p.mrn }}</span>, {{ p.ward }}</small>
              </td>
              <td><WaStatusBadge :status="p.wa_status" /></td>
              <td>{{ p.doctor_name }}</td>
              <td class="balasan" data-kolom="balasan">
                <template v-if="p.last_reply_summary">
                  <span class="perintah" :class="p.last_reply_summary.command">{{ NAMA_PERINTAH[p.last_reply_summary.command] }}</span>
                  <span class="kode">{{ jam(p.last_reply_summary.received_at) }}</span>
                  <small class="sub">dari <span class="kode">{{ p.last_reply_summary.from_masked }}</span></small>
                  <small v-if="p.last_reply_summary.note" class="sub isi-balasan">
                    {{ p.last_reply_summary.command === 'rerun' ? 'Alasan' : 'Catatan' }}: {{ p.last_reply_summary.note }}
                  </small>
                </template>
                <span v-else class="redup">Belum membalas</span>
              </td>
              <td>
                <span class="kode">{{ lamaMenunggu(p.waiting_minutes) }}</span>
                <small v-if="p.escalation_due_at && lewat(p.escalation_due_at)" class="sub teks-kritis">Batas lewat {{ jam(p.escalation_due_at) }}</small>
                <small v-else-if="p.escalation_due_at" class="sub">Eskalasi pukul {{ jam(p.escalation_due_at) }}</small>
              </td>
              <td class="k-aksi">
                <NButton size="small" quaternary @click="dipilihId = p.id">
                  <template #icon><History :size="16" aria-hidden="true" /></template>Riwayat
                </NButton>
              </td>
            </tr>
            <tr v-if="p.wa_status === 'failed'" class="gagal arahan">
              <td colspan="6">
                <div class="isi-arahan" role="alert">
                  <p><Phone :size="16" aria-hidden="true" /><strong>WhatsApp gagal terkirim. Hubungi dokter lewat telepon.</strong></p>
                  <ResendActions v-if="bolehKirim" :permintaan="p" />
                </div>
              </td>
            </tr>
            <tr v-if="p.wa_status === 'reply_unrecognized'" class="tidak-dikenali arahan">
              <td colspan="6">
                <div class="isi-arahan kuning" role="alert">
                  <p>
                    <Phone :size="16" aria-hidden="true" />
                    <strong>Hubungi dokter untuk mengirim ulang sesuai format.</strong>
                    <span v-if="p.last_reply_summary">Balasan diterima: “<span class="mentah">{{ p.last_reply_summary.text }}</span>”</span>
                  </p>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <WaLogsDrawer :permintaan="dipilih" :boleh-kirim="bolehKirim" @tutup="dipilihId = null" />
  </section>
</template>

<style scoped>
.validasi-wa { padding: 0.9rem 1.1rem; margin-top: 0.8rem; }
.kepala { margin-bottom: 0.6rem; }
.kepala h2 { margin: 0; }
.kepala p { margin: 0.2rem 0 0; }
.kosong { color: var(--ink-2); margin: 0; }
.teks-kritis { color: var(--critical); font-weight: 700; }
.teks-kuning { color: var(--warning-ink); font-weight: 700; }
.demo { margin: 0 0 0.6rem; }
/* position: relative menahan label .sr (position: absolute) di dalam wadah gulir; tanpa itu label ikut melebarkan
   seluruh dokumen (audit tata letak T-03). */
.gulir { overflow-x: auto; position: relative; }
.tabel { width: 100%; border-collapse: collapse; min-width: 1060px; }
.k-dokter { width: 12rem; }
.k-balasan { width: 17rem; }
.balasan .kode { margin-left: 0.35rem; }
.perintah { display: inline-block; padding: 0 0.35rem; border-radius: 3px; font-weight: 700; font-size: 0.78rem;
  background: var(--rule-2); color: var(--ink-2); letter-spacing: 0.02em; }
.perintah.approve { background: var(--good-bg); color: var(--good); }
.perintah.rerun, .perintah.note, .perintah.ack { background: var(--steel-bg); color: var(--steel); }
.perintah.unrecognized { background: var(--warning-bg); color: var(--warning-ink); }
.isi-balasan { color: var(--ink-2); }
tr.tidak-dikenali td { background: var(--warning-bg); }
tr.tidak-dikenali td:first-child { box-shadow: inset 4px 0 0 var(--warning); }
tr.tidak-dikenali:not(.arahan) td { border-bottom: none; }
.isi-arahan.kuning p { color: var(--warning-ink); flex-wrap: wrap; }
.mentah { font-family: var(--mono); font-size: 0.88rem; }
.tabel th { text-align: left; font-weight: 700; color: var(--ink-2); border-bottom: 1px solid var(--rule); padding: 0.4rem 0.5rem; font-size: 0.86rem; }
.tabel td { padding: 0.5rem; border-bottom: 1px solid var(--rule-2); vertical-align: top; font-size: 0.92rem; }
.k-pasien { width: 18rem; }
.k-status { width: 11rem; }
.k-aksi { width: 7rem; text-align: right; }
.sub { display: block; color: var(--ink-3); font-size: 0.8rem; margin-top: 0.1rem; }
.sub.teks-kritis { color: var(--critical); }
.tag-kritis { display: inline-flex; align-items: center; gap: 0.2rem; margin-left: 0.4rem; padding: 0 0.35rem; border-radius: 3px;
  background: var(--critical); color: #fff; font-size: 0.72rem; font-weight: 700; vertical-align: 1px; }
tr.gagal td { background: var(--critical-bg); }
tr.gagal td:first-child { box-shadow: inset 4px 0 0 var(--critical); }
tr.gagal:not(.arahan) td { border-bottom: none; }
.isi-arahan { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.6rem 1rem; }
.isi-arahan p { display: inline-flex; align-items: center; gap: 0.4rem; margin: 0; color: #a42526; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
</style>
