<script setup lang="ts">
import { MessageCircle, ShieldCheck, TriangleAlert } from 'lucide-vue-next'
import { jam } from '@/lib/format'

/** Layar pembuka. Sengaja tanpa data pasien: tautan WhatsApp bisa terbaca orang lain. */
defineProps<{ kritis: boolean; berlakuSampai: string | null; sibuk: boolean }>()
defineEmits<{ kirim: [] }>()
</script>

<template>
  <section class="pembuka" aria-labelledby="judul-pembuka">
    <p v-if="kritis" class="label-kritis" role="status">
      <TriangleAlert :size="18" :stroke-width="2.4" aria-hidden="true" /> NILAI KRITIS
    </p>
    <h1 id="judul-pembuka">Permintaan validasi hasil laboratorium</h1>
    <p class="arah">
      Untuk membuka hasil, masukkan kode OTP yang dikirim ke WhatsApp nomor Anda yang terdaftar di laboratorium.
    </p>
    <p v-if="kritis" class="arah-kritis">Hasil ini memuat nilai kritis. Mohon ditinjau segera.</p>

    <button type="button" class="tombol utama" :disabled="sibuk" :aria-busy="sibuk" @click="$emit('kirim')">
      <MessageCircle :size="20" aria-hidden="true" />
      {{ sibuk ? 'Mengirim kode…' : 'Kirim kode OTP' }}
    </button>

    <ul class="catatan">
      <li v-if="berlakuSampai">Tautan berlaku sampai pukul <span class="angka">{{ jam(berlakuSampai) }}</span>.</li>
      <li><ShieldCheck :size="16" aria-hidden="true" /> Tautan ini hanya untuk dokter yang dituju. Jangan diteruskan.</li>
    </ul>
  </section>
</template>

<style scoped>
.pembuka { display: flex; flex-direction: column; gap: 1rem; }
.label-kritis {
  align-self: flex-start; display: inline-flex; align-items: center; gap: 0.4rem; margin: 0;
  padding: 0.3rem 0.65rem; border-radius: 4px; background: var(--critical); color: #fff;
  font-weight: 900; font-size: 0.9rem; letter-spacing: 0.04em;
}
.arah { margin: 0; color: var(--ink-2); font-size: 1rem; }
.arah-kritis { margin: 0; padding: 0.6rem 0.75rem; border-left: 4px solid var(--critical); background: var(--critical-bg);
  font-weight: 700; }
.catatan { list-style: none; margin: 0.25rem 0 0; padding: 0; display: grid; gap: 0.45rem; color: var(--ink-3);
  font-size: 0.88rem; }
.catatan li { display: flex; align-items: flex-start; gap: 0.4rem; }
</style>
