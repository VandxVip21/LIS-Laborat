<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { NButton, NInput, NModal, NRadio, useMessage } from 'naive-ui'
import { get, post } from '@/api/client'
import type { Pasien } from '@/api/tipe'
import { tanggal } from '@/lib/format'

/** Pasien yang kemungkinan orang yang sama. Admin memilih data utama; order pasien lain dipindah ke sana. */
const pesan = useMessage()
const kelompok = ref<{ pasien: Pasien[]; utama: number | null }[]>([])
const memuat = ref(true)
const gabung = ref<{ dari: Pasien[]; ke: Pasien } | null>(null)
const alasan = ref('')

async function muat() {
  memuat.value = true
  try {
    kelompok.value = (await get<{ pasien: Pasien[] }[]>('/pasien/kemungkinan-ganda')).map((g) => ({ pasien: g.pasien, utama: null }))
  } catch (e) {
    pesan.error((e as Error).message)
  } finally {
    memuat.value = false
  }
}
onMounted(muat)

function siapkan(g: { pasien: Pasien[]; utama: number | null }) {
  const ke = g.pasien.find((p) => p.id === g.utama)
  if (!ke) return
  gabung.value = { ke, dari: g.pasien.filter((p) => p.id !== ke.id) }
  alasan.value = ''
}

async function jalankan() {
  if (!gabung.value) return
  try {
    for (const p of gabung.value.dari) {
      await post(`/pasien/${p.id}/gabung`, { ke_id: gabung.value.ke.id, alasan: alasan.value.trim() })
    }
    pesan.success(`${gabung.value.dari.length} data pasien digabung ke ${gabung.value.ke.no_rm}.`)
    gabung.value = null
    await muat()
  } catch (e) {
    pesan.error((e as Error).message)
  }
}
</script>

<template>
  <div>
    <header class="kepala-halaman">
      <h1>Pasien ganda</h1>
      <p>Data pasien dengan NIK sama, atau nama dan tanggal lahir sama. Bila memang orang yang sama, pilih data utama lalu
        gabungkan: semua order dan hasil pindah ke data utama sehingga riwayat dan delta check tidak terpecah.</p>
    </header>
    <p v-if="memuat" class="redup">Memuat...</p>
    <p v-else-if="!kelompok.length" class="panel kosong">Tidak ada data pasien yang terlihat ganda.</p>
    <section v-for="(g, i) in kelompok" :key="i" class="panel kelompok">
      <table class="tabel">
        <thead><tr><th>Utama</th><th>Nama</th><th>No. RM</th><th>NIK</th><th>Jenis kelamin</th><th>Tanggal lahir</th><th>Alamat</th></tr></thead>
        <tbody>
          <tr v-for="p in g.pasien" :key="p.id" :class="{ pilih: g.utama === p.id }">
            <td><NRadio :checked="g.utama === p.id" :aria-label="`Jadikan ${p.no_rm} data utama`" @update:checked="g.utama = p.id" /></td>
            <td><strong>{{ p.nama }}</strong></td><td class="kode">{{ p.no_rm }}</td><td class="kode">{{ p.nik ?? '-' }}</td>
            <td>{{ p.jk === 'L' ? 'Laki-laki' : 'Perempuan' }}</td><td>{{ tanggal(p.tgl_lahir) }}</td><td>{{ p.alamat ?? '-' }}</td>
          </tr>
        </tbody>
      </table>
      <div class="aksi">
        <span class="redup">Bukan orang yang sama? Biarkan saja.</span>
        <NButton type="primary" :disabled="!g.utama" @click="siapkan(g)">Gabungkan ke data utama</NButton>
      </div>
    </section>

    <NModal :show="!!gabung" preset="dialog" type="warning" title="Gabungkan data pasien?" positive-text="Gabungkan"
      negative-text="Batal" :positive-button-props="{ disabled: !alasan.trim() }"
      @positive-click="jalankan" @negative-click="gabung = null" @close="gabung = null">
      <p>Order dari <strong>{{ gabung?.dari.map((p) => p.no_rm).join(', ') }}</strong> dipindah ke
        <strong>{{ gabung?.ke.nama }} ({{ gabung?.ke.no_rm }})</strong>. Data lama tetap disimpan untuk jejak audit tetapi tidak
        muncul lagi di pencarian. Penggabungan tidak bisa dibatalkan dari aplikasi.</p>
      <NInput v-model:value="alasan" placeholder="Alasan, mis. RM ganda dari pendaftaran ulang (wajib)" autofocus />
    </NModal>
  </div>
</template>

<style scoped>
.kelompok { padding: 0.8rem 1rem; margin-bottom: 1rem; }
.kosong { padding: 1rem; }
.tabel { width: 100%; border-collapse: collapse; }
.tabel th { text-align: left; font-weight: 700; color: var(--ink-2); border-bottom: 1px solid var(--rule); padding: 0.35rem 0.4rem; font-size: 0.88rem; }
.tabel td { padding: 0.4rem; border-bottom: 1px solid var(--rule-2); }
.pilih td { background: var(--steel-bg); }
.aksi { display: flex; justify-content: flex-end; align-items: center; gap: 0.8rem; margin-top: 0.7rem; }
</style>
