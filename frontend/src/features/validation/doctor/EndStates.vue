<script setup lang="ts">
import { computed, type Component } from 'vue'
import { Ban, CircleHelp, LogOut, TimerOff, UserCheck, WifiOff, Link2Off } from 'lucide-vue-next'
import { jam } from '@/lib/format'
import type { Akhir } from './alur'

/** tanpaOtp: tahap uji coba (otp_required = false); "masuk lagi" membuka ulang tautan tanpa kode OTP. */
const props = defineProps<{ akhir: Akhir; sibuk?: boolean; tanpaOtp?: boolean }>()
defineEmits<{ ulangi: [] }>()

type Nada = 'baik' | 'netral' | 'peringatan' | 'galat'
interface Layar { ikon: Component; nada: Nada; judul: string; isi: string; tombol?: string }

const layar = computed<Layar>(() => {
  const a = props.akhir
  switch (a.jenis) {
    case 'expired':
      return { ikon: TimerOff, nada: 'netral', judul: 'Tautan sudah kedaluwarsa',
        isi: 'Tautan validasi hanya berlaku dalam waktu terbatas. Bila hasil masih perlu divalidasi, hubungi laboratorium untuk meminta tautan baru.' }
    case 'used':
      return { ikon: Link2Off, nada: 'netral', judul: 'Tautan sudah dipakai',
        isi: 'Permintaan ini sudah diputuskan. Bila keputusan perlu diubah, hubungi laboratorium.' }
    case 'revoked':
      return { ikon: Ban, nada: 'netral', judul: 'Tautan dibatalkan laboratorium',
        isi: 'Laboratorium membatalkan tautan ini, misalnya karena tautan baru sudah dikirim. Buka pesan WhatsApp terbaru dari laboratorium.' }
    case 'unknown':
      return { ikon: CircleHelp, nada: 'netral', judul: 'Tautan tidak dikenali',
        isi: 'Periksa kembali tautan dari pesan WhatsApp laboratorium. Tautan harus dibuka utuh, tanpa diubah.' }
    case 'conflict':
      return { ikon: UserCheck, nada: 'peringatan', judul: 'Hasil sudah divalidasi dokter lain',
        isi: `Diputuskan oleh ${a.oleh}${a.pada ? ` pukul ${jam(a.pada)}` : ''}. Balasan SETUJU atau ULANG untuk permintaan ini tidak lagi mengubah apa pun.` }
    case 'jaringan':
      return { ikon: WifiOff, nada: 'galat', judul: 'Tidak bisa terhubung', isi: a.pesan, tombol: 'Coba lagi' }
    case 'sesi_habis':
      return props.tanpaOtp
        ? { ikon: LogOut, nada: 'netral', judul: 'Sesi validasi berakhir',
          isi: 'Untuk melanjutkan, buka lagi hasilnya dari tautan ini.', tombol: 'Buka lagi' }
        : { ikon: LogOut, nada: 'netral', judul: 'Sesi validasi berakhir',
          isi: 'Untuk melanjutkan, masuk lagi dengan kode OTP baru.', tombol: 'Masuk lagi' }
    case 'idle':
      return props.tanpaOtp
        ? { ikon: LogOut, nada: 'netral', judul: 'Anda keluar otomatis',
          isi: 'Tidak ada aktivitas selama 10 menit, jadi hasil ditutup untuk menjaga kerahasiaan pasien. Buka lagi bila masih perlu memutuskan.',
          tombol: 'Buka lagi' }
        : { ikon: LogOut, nada: 'netral', judul: 'Anda keluar otomatis',
          isi: 'Tidak ada aktivitas selama 10 menit, jadi hasil ditutup untuk menjaga kerahasiaan pasien. Masuk lagi dengan kode OTP baru bila masih perlu memutuskan.',
          tombol: 'Masuk lagi' }
  }
  return { ikon: CircleHelp, nada: 'netral', judul: 'Selesai', isi: '' }
})
</script>

<template>
  <section class="akhir" :class="`nada-${layar.nada}`" role="status" aria-live="polite" :data-akhir="akhir.jenis">
    <span class="ikon-besar" aria-hidden="true"><component :is="layar.ikon" :size="40" :stroke-width="2" /></span>
    <h1>{{ layar.judul }}</h1>
    <p>{{ layar.isi }}</p>
    <button v-if="layar.tombol" type="button" class="tombol utama" :disabled="sibuk" @click="$emit('ulangi')">
      {{ layar.tombol }}
    </button>
  </section>
</template>

<style scoped>
.akhir { display: flex; flex-direction: column; align-items: flex-start; gap: 0.85rem; padding-top: 1rem; }
.akhir p { margin: 0; color: var(--ink-2); font-size: 1rem; }
.ikon-besar { display: inline-flex; padding: 0.7rem; border-radius: 50%; }
.nada-baik .ikon-besar { background: var(--good-bg); color: var(--good); }
.nada-netral .ikon-besar { background: var(--steel-bg); color: var(--steel); }
.nada-peringatan .ikon-besar { background: var(--warning-bg); color: var(--warning-ink); }
.nada-galat .ikon-besar { background: var(--critical-bg); color: var(--critical); }
</style>
