import { defineStore } from 'pinia'
import { ref } from 'vue'
import { get, post } from '@/api/client'
import type { Pengguna, Peran } from '@/api/tipe'

export const useSesi = defineStore('sesi', () => {
  const pengguna = ref<Pengguna | null>(null)
  const dimuat = ref(false)

  async function muat() {
    try {
      pengguna.value = await get<Pengguna>('/auth/saya')
    } catch {
      pengguna.value = null
    } finally {
      dimuat.value = true
    }
  }

  async function masuk(username: string, password: string, otp?: string) {
    pengguna.value = await post<Pengguna>('/auth/masuk', { username, password, ...(otp ? { otp } : {}) })
    dimuat.value = true
  }

  async function keluar() {
    try {
      await post('/auth/keluar')
    } finally {
      pengguna.value = null
    }
  }

  function punyaPeran(...kode: Peran[]) {
    return !!pengguna.value && kode.includes(pengguna.value.peran)
  }

  return { pengguna, dimuat, muat, masuk, keluar, punyaPeran }
})
