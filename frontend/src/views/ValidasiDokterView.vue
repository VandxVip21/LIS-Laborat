<script setup lang="ts">
import { defineAsyncComponent, onMounted } from 'vue'
import { Clock, TestTubes } from 'lucide-vue-next'
import { useIdleLogout } from '@/hooks/useIdleLogout'
import { hitungMundur } from '@/features/validation/doctor/alur'
import { useValidasiDokter } from '@/features/validation/doctor/useValidasiDokter'
import Landing from '@/features/validation/doctor/Landing.vue'
import OtpForm from '@/features/validation/doctor/OtpForm.vue'
import ReplyStatus from '@/features/validation/doctor/ReplyStatus.vue'
import ResultReview from '@/features/validation/doctor/ResultReview.vue'
import WhatsAppReplyPanel from '@/features/validation/doctor/WhatsAppReplyPanel.vue'
import EndStates from '@/features/validation/doctor/EndStates.vue'
import '@/features/validation/doctor/dokter.css'

/**
 * Halaman validasi dokter lewat tautan WhatsApp. Tanpa sesi LIS. Bila API tautan menyatakan otp_required = true,
 * akses lewat OTP ke nomor dokter; bila tidak (tahap uji coba, data dummy saja), hasil langsung dibuka.
 * Dokter melihat hasil di sini lalu memutuskan dengan membalas WhatsApp; status balasan diperbarui tiap 10 detik.
 * Token tautan hanya dipakai untuk memanggil API; tidak pernah ditampilkan atau ditulis ke log.
 */
const props = defineProps<{ token: string }>()

const v = useValidasiDokter(props.token)

// Tombol demo hanya di mode mock; di build lain komponennya tidak dimuat sama sekali.
const SimulasiBalasan = import.meta.env.MODE === 'mock'
  ? defineAsyncComponent(() => import('@/features/validation/SimulasiBalasan.vue'))
  : null

const { peringatan, sisaDetik, tetapMasuk } = useIdleLogout({ aktif: v.sesiAktif, onKeluar: v.keluar })

onMounted(v.muat)
</script>

<template>
  <div class="hal-dokter dok-ui">
    <header class="kop">
      <span class="lambang" aria-hidden="true"><TestTubes :size="20" :stroke-width="2" /></span>
      <span class="nama-sistem">LIS <span>Laboratorium</span></span>
      <!-- Tahap uji coba tanpa OTP (otp_required = false), hanya dengan data dummy. -->
      <span v-if="v.modeUjiCoba.value" class="mode-uji" data-mode-uji-coba>Mode uji coba</span>
    </header>

    <div v-if="peringatan" class="peringatan-idle" role="alert">
      <Clock :size="20" aria-hidden="true" />
      <p>
        Tidak ada aktivitas. Anda keluar otomatis dalam <span class="angka">{{ hitungMundur(sisaDetik) }}</span>.
      </p>
      <button type="button" class="tombol utama" @click="tetapMasuk">Tetap masuk</button>
    </div>

    <main class="isi" :aria-busy="v.tahap.value === 'memuat' || v.tahap.value === 'memuat_hasil'">
      <p v-if="v.tahap.value === 'memuat'" class="memuat">Memuat tautan…</p>
      <p v-else-if="v.tahap.value === 'memuat_hasil'" class="memuat">
        {{ v.modeUjiCoba.value ? 'Memuat hasil…' : 'Kode benar. Memuat hasil…' }}
      </p>

      <Landing
        v-else-if="v.tahap.value === 'pembuka'"
        :kritis="v.kritis.value"
        :berlaku-sampai="v.tautan.value?.expires_at ?? null"
        :sibuk="v.sibuk.value === 'kirim'"
        @kirim="v.kirimOtp"
      />

      <OtpForm
        v-else-if="v.tahap.value === 'otp'"
        :nomor-tersamar="v.nomorTersamar.value"
        :sisa-kirim="v.sisaKirim.value"
        :sisa-percobaan="v.sisaPercobaan.value"
        :galat="v.galat.value"
        :sibuk="v.sibuk.value === 'kirim' || v.sibuk.value === 'verifikasi' ? v.sibuk.value : null"
        @verifikasi="v.verifikasi"
        @kirim-ulang="v.kirimOtp"
      />

      <div v-else-if="v.tahap.value === 'hasil' && v.detail.value" class="susun-hasil">
        <ReplyStatus
          :detail="v.detail.value"
          :diperbarui="v.diperbarui.value"
          :galat-pembaruan="v.galatPembaruan.value"
        />
        <ResultReview :detail="v.detail.value" />
        <WhatsAppReplyPanel
          :kode="v.detail.value.reply_code"
          :nomor="v.detail.value.wa_reply_number"
          :sudah-diputuskan="v.detail.value.decision.status !== 'pending'"
        />
        <component :is="SimulasiBalasan" v-if="SimulasiBalasan" :request-id="v.detail.value.id" @terkirim="v.perbarui" />
      </div>

      <EndStates v-else-if="v.akhir.value" :akhir="v.akhir.value" :tanpa-otp="v.modeUjiCoba.value" @ulangi="v.muat" />
    </main>
  </div>
</template>

<style scoped>
.hal-dokter { min-height: 100dvh; background: var(--page); color: var(--ink); font-size: 16px; }
.kop {
  display: flex; align-items: center; gap: 0.55rem; padding: 0.7rem 1rem; background: var(--surface);
  border-bottom: 1px solid var(--rule);
}
.lambang { display: inline-flex; padding: 0.35rem; border-radius: 6px; background: var(--steel); color: #fff; }
.nama-sistem { font-weight: 900; font-size: 1.05rem; letter-spacing: 0.02em; }
.nama-sistem span { font-weight: 400; color: var(--ink-2); letter-spacing: 0; }
.mode-uji {
  margin-left: auto; padding: 0.15rem 0.5rem; border: 1px solid var(--warning); border-radius: 999px;
  background: var(--warning-bg); color: var(--warning-ink); font-size: 0.78rem; font-weight: 700; white-space: nowrap;
}
.isi { max-width: 640px; margin: 0 auto; padding: 1.25rem 1rem 2rem; }
.memuat { color: var(--ink-2); margin: 1rem 0; }
.susun-hasil { display: flex; flex-direction: column; gap: 1.25rem; }

.peringatan-idle {
  position: sticky; top: 0; z-index: 20; display: grid; grid-template-columns: auto 1fr; align-items: center;
  gap: 0.5rem 0.6rem; padding: 0.75rem 1rem; background: var(--warning-bg); border-bottom: 2px solid var(--warning);
  color: var(--warning-ink); font-weight: 700;
}
.peringatan-idle p { margin: 0; }
.peringatan-idle .tombol { grid-column: 1 / -1; }
</style>
