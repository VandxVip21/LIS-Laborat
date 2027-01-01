<script setup lang="ts">
import { NButton } from 'naive-ui'
import { CircleCheck, Pencil, Plus } from 'lucide-vue-next'
import type { Instrument } from '@/api/instruments'
import { tanggalJam } from '@/lib/format'
import LencanaStatus from './LencanaStatus.vue'
import { alamatKoneksi, namaArah, namaKoneksi, namaProtokol, ringkasan, sejak } from './tampilan'

/**
 * Tabel alat untuk fitur "Koneksi alat". Hanya menampilkan; muat data, form, dan pop-up diurus `KoneksiAlat.vue`.
 * Alat FOLDER dan alat nonaktif tetap tampil tanpa tombol Hubungkan/Uji koneksi (setelannya di Master data).
 */
defineProps<{
  daftar: Instrument[]
  memuat: boolean
  galat: string
  bolehUbah: boolean
  bolehUji: boolean
  /** Baris yang baru tersambung: disorot hijau muda beberapa detik. */
  sorotId: number | null
  kini: number
}>()
const emit = defineEmits<{ tambah: []; ubah: [Instrument]; uji: [Instrument] }>()

const bisaDiuji = (a: Instrument) => a.active && a.connection.type !== 'folder'
const MASTER = { name: 'master', params: { entitas: 'alat' } }
</script>

<template>
  <section class="panel daftar-alat" aria-labelledby="judul-koneksi-alat">
    <header class="kepala">
      <div>
        <h2 id="judul-koneksi-alat">Koneksi alat</h2>
        <p class="redup" aria-live="polite">
          <template v-if="daftar.length">{{ ringkasan(daftar) }}. </template>Diperbarui tiap 15 detik.
        </p>
      </div>
      <NButton v-if="bolehUbah" type="primary" @click="emit('tambah')">
        <template #icon><Plus :size="16" aria-hidden="true" /></template>
        Tambah alat
      </NButton>
    </header>

    <p v-if="galat" class="teks-buruk" role="alert">Daftar alat gagal dimuat: {{ galat }}</p>
    <p v-else-if="!memuat && !daftar.length" class="kosong">
      Belum ada alat.<template v-if="bolehUbah"> Tekan "Tambah alat" untuk menyambungkan analyzer pertama.</template>
    </p>

    <div v-if="daftar.length" class="gulir">
      <table class="tabel">
        <thead>
          <tr>
            <th scope="col">Nama alat</th><th scope="col">Model</th><th scope="col">Koneksi</th><th scope="col">Protokol</th>
            <th scope="col" class="k-status">Status</th><th scope="col">Data terakhir</th>
            <th v-if="bolehUji || bolehUbah" scope="col" class="k-aksi">Aksi</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in daftar" :key="a.id" :data-alat="a.id" :class="{ disorot: sorotId === a.id, nonaktif: !a.active }">
            <th scope="row" class="k-nama">
              <strong>{{ a.name }}</strong>
              <span v-if="sorotId === a.id" class="baru" data-baru-terhubung>
                <CircleCheck :size="14" aria-hidden="true" />Baru terhubung
              </span>
              <small class="sub">{{ a.test_type ?? 'Jenis pemeriksaan belum diisi' }}</small>
            </th>
            <td>{{ a.model ?? '-' }}</td>
            <td>
              {{ namaKoneksi(a) }}
              <small class="sub kode alamat">{{ alamatKoneksi(a) }}</small>
              <small v-if="a.connection.type === 'tcp_server' && a.connection.allowed_ips" class="sub">
                Hanya dari <span class="kode">{{ a.connection.allowed_ips }}</span>
              </small>
            </td>
            <td>
              {{ namaProtokol(a) }}
              <small class="sub">{{ namaArah(a.direction) }}</small>
            </td>
            <td>
              <LencanaStatus :status="a.status" />
              <small v-if="a.status === 'offline' && a.status_detail" class="sub detail-buruk">{{ a.status_detail }}</small>
            </td>
            <td>
              <span :title="a.last_message_at ? tanggalJam(a.last_message_at) : undefined">{{ sejak(a.last_message_at, kini) }}</span>
            </td>
            <td v-if="bolehUji || bolehUbah" class="k-aksi">
              <div class="aksi">
                <template v-if="bisaDiuji(a)">
                  <NButton v-if="bolehUji" size="small" :type="a.status === 'offline' ? 'primary' : 'default'"
                    @click="emit('uji', a)">
                    {{ a.status === 'offline' ? 'Hubungkan' : 'Uji koneksi' }}
                    <span class="sr"> {{ a.name }}</span>
                  </NButton>
                  <NButton v-if="bolehUbah" size="small" quaternary @click="emit('ubah', a)">
                    <template #icon><Pencil :size="14" aria-hidden="true" /></template>
                    Ubah<span class="sr"> {{ a.name }}</span>
                  </NButton>
                </template>
                <template v-else>
                  <small class="redup">
                    {{ a.connection.type === 'folder' ? 'Alat folder' : 'Alat nonaktif' }}<template v-if="bolehUbah">,
                      <RouterLink :to="MASTER">atur di Master data</RouterLink></template>
                  </small>
                </template>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.daftar-alat { padding: 0.9rem 1.1rem; margin-bottom: 1.2rem; }
.kepala { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 0.7rem; }
.kepala p { margin: 0.2rem 0 0; }
.kosong { color: var(--ink-2); margin: 0; }
.teks-buruk { color: var(--critical); font-weight: 700; }
.gulir { overflow-x: auto; }
.tabel { width: 100%; border-collapse: collapse; min-width: 980px; }
.tabel thead th { text-align: left; font-weight: 700; color: var(--ink-2); border-bottom: 1px solid var(--rule); padding: 0.4rem 0.5rem; font-size: 0.86rem; }
.tabel td, .tabel tbody th { padding: 0.55rem 0.5rem; border-bottom: 1px solid var(--rule-2); vertical-align: top; font-size: 0.92rem; text-align: left; font-weight: 400; }
.k-nama strong { font-weight: 700; }
.k-status { width: 12rem; }
.k-aksi { width: 13rem; }
.sub { display: block; color: var(--ink-3); font-size: 0.8rem; margin-top: 0.1rem; }
.alamat { color: var(--ink-2); font-size: 0.82rem; }
.detail-buruk { color: var(--critical); max-width: 16rem; overflow-wrap: anywhere; }
.aksi { display: flex; gap: 0.3rem; align-items: center; flex-wrap: wrap; }
tr.nonaktif td, tr.nonaktif th { color: var(--ink-2); }
/*
 * Baris yang baru tersambung: hijau muda + garis kiri + teks "Baru terhubung" (penanda tidak hanya warna), memudar
 * setelah beberapa detik. Dengan prefers-reduced-motion: muncul dan hilang tanpa transisi.
 */
tbody tr td, tbody tr th { transition: background-color 0.6s ease; }
tr.disorot td, tr.disorot th { background: var(--good-bg); }
tr.disorot th { box-shadow: inset 4px 0 0 var(--good); }
.baru {
  display: inline-flex; align-items: center; gap: 0.2rem; margin-left: 0.4rem; padding: 0 0.35rem; vertical-align: 1px;
  font-size: 0.76rem; font-weight: 700; color: var(--good); border: 1px solid var(--good); border-radius: 999px; white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  tbody tr td, tbody tr th { transition: none; }
}
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
