<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NForm, NFormItem, NInput } from 'naive-ui'
import { post } from '@/api/client'
import { useSesi } from '@/stores/sesi'

const sesi = useSesi()
const router = useRouter()
const lama = ref('')
const baru = ref('')
const ulang = ref('')
const galat = ref('')
const proses = ref(false)
const wajib = computed(() => sesi.pengguna?.wajib_ganti_password)
const valid = computed(() => baru.value.length >= 10 && baru.value === ulang.value && lama.value)
const kedaluwarsa = computed(() => sesi.pengguna?.alasan_ganti_password === 'KEDALUWARSA')

async function simpan() {
  galat.value = ''
  proses.value = true
  try {
    await post('/auth/ganti-password', { lama: lama.value, baru: baru.value })
    await sesi.muat()
    router.replace('/')
  } catch (e) {
    galat.value = (e as Error).message
  } finally {
    proses.value = false
  }
}
</script>

<template>
  <div class="layar">
    <section class="kartu">
      <h1>Ganti password</h1>
      <p class="sub" v-if="wajib && kedaluwarsa">Password Anda sudah melewati masa berlakunya. Buat password baru sebelum melanjutkan.</p>
      <p class="sub" v-else-if="wajib">Ini login pertama Anda, atau password Anda baru direset admin. Buat password baru sebelum mulai bekerja.</p>
      <ul class="aturan">
        <li>Minimal 10 karakter, berisi huruf dan angka</li>
        <li>Tidak memuat username Anda</li>
        <li>Berbeda dari 5 password terakhir</li>
      </ul>
      <NForm @submit.prevent="simpan">
        <NFormItem label="Password sekarang" :show-feedback="false" class="baris">
          <NInput v-model:value="lama" type="password" :input-props="{ autocomplete: 'current-password' }" />
        </NFormItem>
        <NFormItem label="Password baru" :show-feedback="false" class="baris">
          <NInput v-model:value="baru" type="password" :input-props="{ autocomplete: 'new-password' }" />
        </NFormItem>
        <NFormItem label="Ulangi password baru" :show-feedback="false" class="baris">
          <NInput v-model:value="ulang" type="password" :input-props="{ autocomplete: 'new-password' }" />
        </NFormItem>
        <p v-if="ulang && baru !== ulang" class="galat">Password baru dan ulangannya belum sama.</p>
        <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
        <NButton type="primary" attr-type="submit" block :loading="proses" :disabled="!valid">Simpan password</NButton>
        <NButton v-if="!wajib" quaternary block class="batal" @click="router.back()">Batal</NButton>
      </NForm>
    </section>
  </div>
</template>

<style scoped>
.layar { min-height: 100vh; display: grid; place-items: center; padding: 1rem; background: var(--page); }
.kartu { width: min(400px, 100%); background: var(--surface); border: 1px solid var(--rule); border-radius: 6px; padding: 2rem; }
.sub { color: var(--ink-2); margin: 0.4rem 0 1.2rem; }
.baris { margin-bottom: 0.9rem; }
.galat { color: var(--critical); margin: 0 0 0.8rem; }
.batal { margin-top: 0.5rem; }
.aturan { margin: 0 0 1.1rem; padding-left: 1.1rem; color: var(--ink-2); font-size: 0.92rem; }
</style>
