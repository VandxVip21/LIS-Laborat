<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { CircleAlert } from 'lucide-vue-next'
import { bersihkanKode, hitungMundur } from './alur'

const props = defineProps<{
  nomorTersamar: string
  sisaKirim: number
  /** null = belum pernah salah. */
  sisaPercobaan: number | null
  galat: string | null
  sibuk: 'kirim' | 'verifikasi' | null
}>()
const emit = defineEmits<{ verifikasi: [kode: string]; kirimUlang: [] }>()

const kode = ref('')
const kolom = ref<HTMLInputElement | null>(null)
const habis = computed(() => props.sisaPercobaan === 0)
const lengkap = computed(() => kode.value.length === 6)

function ketik(e: Event) {
  const el = e.target as HTMLInputElement
  kode.value = bersihkanKode(el.value)
  el.value = kode.value
}

function kirim() {
  if (!lengkap.value || habis.value || props.sibuk) return
  emit('verifikasi', kode.value)
}

// Kode ditolak: kosongkan dan fokuskan lagi supaya dokter langsung mengetik ulang.
watch(() => props.galat, (g) => {
  if (!g) return
  kode.value = ''
  nextTick(() => kolom.value?.focus())
})
// Kode baru dikirim: kosongkan isian lama.
watch(() => props.sisaKirim, (baru, lama) => { if (baru > lama) kode.value = '' })

onMounted(() => kolom.value?.focus())
</script>

<template>
  <form class="otp" novalidate @submit.prevent="kirim">
    <h1>Masukkan kode OTP</h1>
    <p class="arah">
      Kode 6 angka dikirim lewat WhatsApp ke nomor <span class="mono">{{ nomorTersamar }}</span>.
    </p>

    <label for="kode-otp" class="label">Kode OTP</label>
    <input
      id="kode-otp"
      ref="kolom"
      class="kolom-otp mono"
      :value="kode"
      type="text"
      inputmode="numeric"
      pattern="[0-9]*"
      autocomplete="one-time-code"
      maxlength="6"
      placeholder="••••••"
      :aria-invalid="!!galat"
      :aria-describedby="galat ? 'galat-otp' : undefined"
      :disabled="habis"
      @input="ketik"
    />

    <p v-if="galat" id="galat-otp" class="galat-tempat" role="alert">
      <CircleAlert :size="18" aria-hidden="true" />
      <span>
        {{ galat }}
        <template v-if="sisaPercobaan !== null && sisaPercobaan > 0"> Sisa {{ sisaPercobaan }} percobaan.</template>
        <template v-else-if="habis"> Minta kode baru di bawah.</template>
      </span>
    </p>

    <button type="submit" class="tombol utama" :disabled="!lengkap || habis || sibuk !== null" :aria-busy="sibuk === 'verifikasi'">
      {{ sibuk === 'verifikasi' ? 'Memeriksa kode…' : 'Verifikasi' }}
    </button>

    <div class="kirim-ulang">
      <p v-if="sisaKirim > 0" class="tunggu" aria-live="polite">
        Belum menerima kode? Kirim ulang dalam <span class="angka">{{ hitungMundur(sisaKirim) }}</span>.
      </p>
      <button v-else type="button" class="tombol kedua" :disabled="sibuk !== null" @click="emit('kirimUlang')">
        {{ sibuk === 'kirim' ? 'Mengirim kode…' : 'Kirim ulang kode' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.otp { display: flex; flex-direction: column; gap: 0.9rem; }
.arah { margin: 0; color: var(--ink-2); font-size: 1rem; }
.label { font-weight: 700; margin-bottom: -0.45rem; }
.kolom-otp {
  width: 100%; min-height: 56px; padding: 0.4rem 0.75rem; border: 1px solid #b9c6c3; border-radius: 6px;
  background: var(--surface); color: var(--ink); font-size: 1.75rem; letter-spacing: 0.5em; text-align: center;
}
.kolom-otp::placeholder { color: #c4cecb; }
.kolom-otp[aria-invalid='true'] { border-color: var(--critical); }
.kolom-otp:disabled { background: var(--rule-2); }
.kirim-ulang { border-top: 1px solid var(--rule); padding-top: 0.9rem; }
.tunggu { margin: 0; color: var(--ink-2); }
</style>
