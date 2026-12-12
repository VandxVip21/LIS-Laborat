<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NForm, NFormItem, NInput } from 'naive-ui'
import { useSesi } from '@/stores/sesi'
import { GalatApi } from '@/api/client'

const sesi = useSesi()
const router = useRouter()
const route = useRoute()
const username = ref('')
const password = ref('')
const galat = ref('')
const proses = ref(false)
const otp = ref('')
const perluOtp = ref(false)

async function masuk() {
  galat.value = ''
  proses.value = true
  try {
    await sesi.masuk(username.value.trim(), password.value, perluOtp.value ? otp.value.trim() : undefined)
    const kembali = typeof route.query.kembali === 'string' && route.query.kembali.startsWith('/') ? route.query.kembali : '/'
    router.replace(sesi.pengguna?.wajib_ganti_password ? { name: 'ganti-password' } : kembali)
  } catch (e) {
    if (e instanceof GalatApi && e.kode === 'OTP_DIPERLUKAN') {
      perluOtp.value = true
      return
    }
    otp.value = ''
    galat.value = (e as Error).message
  } finally {
    proses.value = false
  }
}
</script>

<template>
  <div class="layar">
    <section class="kartu">
      <h1>LIS</h1>
      <p class="sub">Sistem informasi laboratorium. Masuk dengan akun yang diberikan admin lab.</p>
      <p v-if="route.query.habis" class="info">Sesi Anda berakhir. Masuk lagi untuk melanjutkan.</p>
      <NForm @submit.prevent="masuk">
        <NFormItem label="Username" :show-feedback="false" class="baris">
          <NInput v-model:value="username" autofocus :input-props="{ autocomplete: 'username', name: 'username' }" />
        </NFormItem>
        <NFormItem label="Password" :show-feedback="false" class="baris">
          <NInput v-model:value="password" type="password" show-password-on="click"
            :input-props="{ autocomplete: 'current-password', name: 'password' }" @keyup.enter="masuk" />
        </NFormItem>
        <NFormItem v-if="perluOtp" label="Kode verifikasi" :show-feedback="false" class="baris">
          <NInput v-model:value="otp" autofocus placeholder="6 digit dari aplikasi autentikator" maxlength="6"
            :input-props="{ autocomplete: 'one-time-code', inputmode: 'numeric', name: 'otp' }" @keyup.enter="masuk" />
        </NFormItem>
        <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
        <NButton type="primary" attr-type="submit" block :loading="proses"
          :disabled="!username || !password || (perluOtp && otp.trim().length !== 6)">Masuk</NButton>
      </NForm>
    </section>
  </div>
</template>

<style scoped>
.layar { min-height: 100vh; display: grid; place-items: center; padding: 1rem;
  background: linear-gradient(180deg, var(--ink) 0 38%, var(--page) 38% 100%); }
.kartu { width: min(380px, 100%); background: var(--surface); border-radius: 6px; padding: 2rem 2rem 1.6rem;
  box-shadow: 0 1px 0 var(--rule), 0 12px 32px rgba(29, 43, 42, 0.12); }
h1 { font-size: 2.4rem; letter-spacing: 0.04em; }
.sub { color: var(--ink-2); margin: 0.3rem 0 1.4rem; }
.info { background: var(--steel-bg); color: var(--steel); padding: 0.5rem 0.7rem; border-radius: 4px; margin: 0 0 1rem; }
.baris { margin-bottom: 0.9rem; }
.galat { color: var(--critical); margin: 0 0 0.8rem; }
</style>
