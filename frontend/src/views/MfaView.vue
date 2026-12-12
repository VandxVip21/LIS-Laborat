<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NInput } from 'naive-ui'
import QRCode from 'qrcode'
import { post } from '@/api/client'
import { useSesi } from '@/stores/sesi'

const sesi = useSesi()
const router = useRouter()
const rahasia = ref('')
const gambar = ref('')
const otp = ref('')
const galat = ref('')
const proses = ref(false)

onMounted(async () => {
  if (sesi.pengguna?.mfa_aktif) return
  try {
    const r = await post<{ rahasia: string; uri: string }>('/auth/mfa/mulai')
    rahasia.value = r.rahasia
    gambar.value = await QRCode.toDataURL(r.uri, { margin: 1, width: 220 })
  } catch (e) {
    galat.value = (e as Error).message
  }
})

const rahasiaTampil = () => rahasia.value.replace(/(.{4})/g, '$1 ').trim()

async function aktifkan() {
  galat.value = ''
  proses.value = true
  try {
    await post('/auth/mfa/aktifkan', { otp: otp.value.trim() })
    await sesi.muat()
    router.replace('/')
  } catch (e) {
    galat.value = (e as Error).message
    otp.value = ''
  } finally {
    proses.value = false
  }
}
</script>

<template>
  <div class="layar">
    <section class="kartu">
      <h1>Verifikasi dua langkah</h1>
      <p v-if="sesi.pengguna?.mfa_aktif" class="sub">Verifikasi dua langkah sudah aktif untuk akun ini.</p>
      <template v-else>
        <p class="sub">Akun {{ sesi.pengguna?.peran === 'ADMIN' ? 'administrator' : 'dokter validator' }} wajib memakai kode dari HP
          selain password. Pasang aplikasi autentikator (Google Authenticator, Microsoft Authenticator, atau sejenisnya), lalu:</p>
        <ol class="langkah">
          <li>Di aplikasi, pilih tambah akun lalu pindai kode QR ini.
            <img v-if="gambar" :src="gambar" alt="Kode QR untuk aplikasi autentikator" class="qr" />
            <span v-if="rahasia" class="manual">Tidak bisa memindai? Ketik kunci ini: <code>{{ rahasiaTampil() }}</code></span>
          </li>
          <li>Ketik kode 6 digit yang tampil di aplikasi.
            <NInput v-model:value="otp" maxlength="6" placeholder="000000" class="otp"
              :input-props="{ autocomplete: 'one-time-code', inputmode: 'numeric', 'aria-label': 'Kode verifikasi' }" @keyup.enter="aktifkan" />
          </li>
        </ol>
        <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
        <NButton type="primary" block :loading="proses" :disabled="otp.trim().length !== 6" @click="aktifkan">Aktifkan</NButton>
      </template>
      <NButton quaternary block class="keluar" @click="sesi.keluar().then(() => router.replace({ name: 'masuk' }))">Keluar</NButton>
    </section>
  </div>
</template>

<style scoped>
.layar { min-height: 100vh; display: grid; place-items: center; padding: 1rem; background: var(--page); }
.kartu { width: min(460px, 100%); background: var(--surface); border: 1px solid var(--rule); border-radius: 6px; padding: 2rem; }
.sub { color: var(--ink-2); margin: 0.4rem 0 1rem; }
.langkah { padding-left: 1.2rem; margin: 0 0 1rem; }
.langkah li { margin-bottom: 1rem; }
.qr { display: block; margin: 0.6rem 0 0.4rem; border: 1px solid var(--rule); }
.manual { display: block; font-size: 0.88rem; color: var(--ink-2); }
.manual code { font-family: ui-monospace, monospace; color: var(--ink); }
.otp { margin-top: 0.5rem; max-width: 180px; font-size: 1.2rem; letter-spacing: 0.2em; }
.galat { color: var(--critical); margin: 0 0 0.8rem; }
.keluar { margin-top: 0.5rem; }
</style>
