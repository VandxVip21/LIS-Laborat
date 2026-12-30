<script setup lang="ts">
import { ref } from 'vue'
import { NButton, useMessage } from 'naive-ui'
import { Send, UserRoundPlus } from 'lucide-vue-next'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { labValidationApi } from '@/api/validation'
import type { PendingValidation, ResendTarget } from '@/api/types'
import { KUNCI_PERMINTAAN_VALIDASI, kunciLogWa } from '@/hooks/usePendingValidations'

/** Kirim ulang WhatsApp ke dokter yang sama, atau ke dokter cadangan dari jadwal jaga. */
const props = defineProps<{ permintaan: PendingValidation }>()
const emit = defineEmits<{ terkirim: [hasil: PendingValidation] }>()

const queryClient = useQueryClient()
const pesan = useMessage()
const tujuan = ref<ResendTarget | null>(null)
const galat = ref('')

const kirim = useMutation({
  mutationFn: (t: ResendTarget) => labValidationApi.resend(props.permintaan.id, t),
  onSuccess: (hasil) => {
    // Tampilkan status baru seketika, tanpa menunggu polling berikutnya.
    queryClient.setQueryData<PendingValidation[]>(KUNCI_PERMINTAAN_VALIDASI,
      (lama) => lama?.map((p) => (p.id === hasil.id ? hasil : p)))
    void queryClient.invalidateQueries({ queryKey: kunciLogWa(hasil.id) })
    pesan.success(`WhatsApp dikirim ulang ke ${hasil.doctor_name}.`)
    emit('terkirim', hasil)
  },
})

async function tekan(t: ResendTarget) {
  tujuan.value = t
  galat.value = ''
  try {
    await kirim.mutateAsync(t)
  } catch (e) {
    galat.value = `Gagal mengirim ulang: ${(e as Error).message} Tetap hubungi dokter lewat telepon.`
  } finally {
    tujuan.value = null
  }
}
</script>

<template>
  <div class="aksi">
    <NButton :loading="tujuan === 'same'" :disabled="kirim.isPending.value" @click="tekan('same')">
      <template #icon><Send :size="16" aria-hidden="true" /></template>Kirim ulang
    </NButton>
    <NButton :loading="tujuan === 'backup'" :disabled="kirim.isPending.value" @click="tekan('backup')">
      <template #icon><UserRoundPlus :size="16" aria-hidden="true" /></template>Kirim ke dokter cadangan
    </NButton>
    <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
  </div>
</template>

<style scoped>
.aksi { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.aksi :deep(.n-button) { min-height: 36px; }
.galat { flex-basis: 100%; margin: 0.2rem 0 0; color: var(--critical); font-weight: 700; }
</style>
