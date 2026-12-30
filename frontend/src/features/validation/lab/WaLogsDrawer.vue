<script setup lang="ts">
import { computed } from 'vue'
import { NDrawer, NDrawerContent } from 'naive-ui'
import { ArrowDownLeft, ArrowUpRight, Phone } from 'lucide-vue-next'
import type { PendingValidation } from '@/api/types'
import { useWaLogs } from '@/hooks/usePendingValidations'
import { jam, tanggalJam } from '@/lib/format'
import { NAMA_PERINTAH } from '../balasan'
import ResendActions from './ResendActions.vue'
import WaStatusBadge from './WaStatusBadge.vue'

/**
 * Riwayat WhatsApp satu permintaan: kiriman keluar (waktu, dokter, nomor tersamar, status, siapa yang mengirim ulang)
 * dan balasan masuk (teks apa adanya, perintah yang terbaca, nomor pengirim tersamar, diterapkan atau diabaikan).
 */
const props = defineProps<{ permintaan: PendingValidation | null; bolehKirim: boolean }>()
const emit = defineEmits<{ tutup: [] }>()

const id = computed(() => props.permintaan?.id ?? null)
const { data: log, galat, memuat } = useWaLogs(id)
const balasan = computed(() => props.permintaan?.last_reply_summary ?? null)
</script>

<template>
  <NDrawer :show="!!permintaan" :width="540" placement="right" @update:show="(v: boolean) => { if (!v) emit('tutup') }">
    <NDrawerContent v-if="permintaan" closable :native-scrollbar="false">
      <template #header>
        <span class="judul">Riwayat WhatsApp</span>
        <small class="sub">{{ permintaan.patient_name }}, <span class="kode">{{ permintaan.mrn }}</span>, {{ permintaan.ward }}</small>
      </template>

      <section v-if="permintaan.wa_status === 'failed'" class="gagal" role="alert">
        <p><strong>WhatsApp gagal terkirim. Hubungi dokter lewat telepon.</strong></p>
        <ResendActions v-if="bolehKirim" :permintaan="permintaan" />
      </section>

      <section v-if="permintaan.wa_status === 'reply_unrecognized'" class="kuning" role="alert">
        <p><Phone :size="16" aria-hidden="true" /><strong>Balasan tidak dikenali. Hubungi dokter untuk mengirim ulang sesuai format.</strong></p>
        <small class="sub">Contoh: SETUJU, ULANG diikuti alasan, atau CATATAN diikuti catatan, lalu kode permintaan.</small>
      </section>

      <section class="ringkas" data-bagian="balasan-dokter">
        <h3>Balasan dokter</h3>
        <template v-if="balasan">
          <p class="baris-ringkas">
            <span class="perintah" :class="balasan.command">{{ NAMA_PERINTAH[balasan.command] }}</span>
            <span>pukul <span class="kode">{{ jam(balasan.received_at) }}</span> dari <span class="kode">{{ balasan.from_masked }}</span></span>
          </p>
          <p v-if="balasan.note" class="catatan">{{ balasan.command === 'rerun' ? 'Alasan' : 'Catatan' }}: {{ balasan.note }}</p>
        </template>
        <p v-else class="redup">Belum ada balasan dari dokter tujuan.</p>
      </section>

      <p v-if="galat" class="teks-kritis" role="alert">Riwayat gagal dimuat: {{ galat }}</p>
      <p v-else-if="memuat" class="redup">Memuat riwayat…</p>
      <p v-else-if="!log.length" class="redup">Belum ada pengiriman.</p>
      <ol v-else class="riwayat">
        <template v-for="l in log" :key="l.id">
          <li v-if="l.direction === 'in'" class="masuk" :class="{ abaikan: l.matched === false }" data-arah="masuk">
            <div class="baris">
              <span class="arah"><ArrowDownLeft :size="15" aria-hidden="true" />Balasan masuk</span>
              <span class="kode waktu">{{ tanggalJam(l.at) }}</span>
            </div>
            <blockquote class="mentah">{{ l.raw_text }}</blockquote>
            <small class="sub">
              Dari <span class="kode">{{ l.from_masked }}</span>.
              Terbaca: <strong>{{ l.parsed_command ? NAMA_PERINTAH[l.parsed_command] : 'Tidak dikenali' }}</strong>.
            </small>
            <small v-if="l.matched === false" class="sub alasan">{{ l.reason ?? 'Diabaikan, status tidak berubah.' }}</small>
          </li>
          <li v-else :class="{ gagal: l.status === 'failed' }" data-arah="keluar">
            <div class="baris">
              <span class="arah"><ArrowUpRight :size="15" aria-hidden="true" />Pesan keluar</span>
              <span class="kode waktu">{{ tanggalJam(l.at) }}</span>
            </div>
            <div class="baris">
              <span>{{ l.doctor_name }} <span class="kode redup">{{ l.masked_phone }}</span></span>
              <WaStatusBadge :status="l.status" />
            </div>
            <small class="sub">{{ l.resent_by ? `Dikirim ulang oleh ${l.resent_by}` : 'Dikirim otomatis oleh sistem' }}</small>
            <small v-if="l.error" class="sub teks-kritis">{{ l.error }}</small>
          </li>
        </template>
      </ol>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped>
.judul { display: block; }
.sub { display: block; color: var(--ink-3); font-size: 0.82rem; font-weight: 400; margin-top: 0.15rem; }
.teks-kritis { color: var(--critical); }
.gagal { background: var(--critical-bg); border-left: 4px solid var(--critical); padding: 0.7rem 0.8rem; margin-bottom: 1rem; }
.gagal p { margin: 0 0 0.6rem; color: #a42526; }
.kuning { background: var(--warning-bg); border-left: 4px solid var(--warning); padding: 0.7rem 0.8rem; margin-bottom: 1rem; }
.kuning p { margin: 0; color: var(--warning-ink); display: flex; gap: 0.4rem; align-items: center; }
.ringkas { border: 1px solid var(--rule); border-radius: 4px; padding: 0.7rem 0.8rem; margin-bottom: 1rem; }
.ringkas h3 { margin: 0 0 0.4rem; font-size: 0.86rem; color: var(--ink-2); }
.ringkas p { margin: 0; }
.baris-ringkas { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
.catatan { margin-top: 0.3rem !important; color: var(--ink-2); }
.perintah { display: inline-block; padding: 0 0.35rem; border-radius: 3px; font-weight: 700; font-size: 0.78rem;
  background: var(--rule-2); color: var(--ink-2); }
.perintah.approve { background: var(--good-bg); color: var(--good); }
.perintah.rerun, .perintah.note, .perintah.ack { background: var(--steel-bg); color: var(--steel); }
.perintah.unrecognized { background: var(--warning-bg); color: var(--warning-ink); }
.riwayat { list-style: none; margin: 0; padding: 0; }
.riwayat li { padding: 0.65rem 0; border-bottom: 1px solid var(--rule-2); }
.riwayat li.gagal { margin: 0; padding: 0.65rem 0.6rem; border-left-width: 3px; }
.riwayat li.masuk { padding-left: 0.6rem; border-left: 3px solid var(--steel); }
.riwayat li.masuk.abaikan { border-left-color: var(--rule); }
.baris { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 0.2rem; }
.arah { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.82rem; font-weight: 700; color: var(--ink-2); }
.waktu { font-size: 0.86rem; }
.mentah { margin: 0.2rem 0; padding: 0.35rem 0.5rem; background: var(--page); border-radius: 3px;
  font-family: var(--mono); font-size: 0.86rem; white-space: pre-wrap; word-break: break-word; }
.alasan { color: var(--ink-2); font-style: italic; }
</style>
