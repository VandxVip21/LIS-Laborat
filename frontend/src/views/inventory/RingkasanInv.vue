<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NButton } from 'naive-ui'
import { get } from '@/api/client'
import type { Dashboard } from '@/api/inventory'
import { NAMA_JENIS_MUTASI } from '@/api/inventory'
import { jumlah, tanggal, tanggalJam } from '@/lib/format'
import { NAMA_SESI } from '@/api/inventory'
import GrafikPemakaian from './GrafikPemakaian.vue'
import { nadaEd } from './opsi'
import { useSesi } from '@/stores/sesi'

const emit = defineEmits<{ buka: [halaman: string] }>()
const d = ref<Dashboard | null>(null)
const galat = ref('')
const bolehSuhu = useSesi().punyaPeran('ADMIN', 'ANALIS')

onMounted(async () => {
  try { d.value = await get<Dashboard>('/inventory/dashboard') } catch (e) { galat.value = (e as Error).message }
})

/** Lokasi yang belum mengisi log suhu hari ini, digabung per lokasi: "Kulkas reagen 1: pagi, sore". */
const suhuKosong = computed(() => {
  const per = new Map<string, string[]>()
  for (const s of d.value?.suhu_belum_diisi ?? []) per.set(s.lokasi, [...(per.get(s.lokasi) ?? []), NAMA_SESI[s.sesi]!.toLowerCase()])
  return [...per.entries()]
})
const ed30 = computed(() => (d.value?.akan_kedaluwarsa ?? []).filter((x) => x.sisa_hari <= 30).length)
/** T-08: ringkasan hanya memuat 5 pemakaian tertunda terbaru; daftar lengkap ada di tab Stok. */
const TERTUNDA_DITAMPILKAN = 5
const tertundaTerbaru = computed(() => [...(d.value?.pemakaian_tertunda ?? [])]
  .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, TERTUNDA_DITAMPILKAN))
</script>

<template>
  <p v-if="galat" class="galat">{{ galat }}</p>
  <div v-else-if="d" class="ringkasan">
    <div class="angka-utama">
      <button type="button" class="kotak" :class="{ kritis: d.pemakaian_tertunda.length }" @click="emit('buka', 'stok')">
        <strong>{{ d.pemakaian_tertunda.length }}</strong><span>Pemakaian tertunda</span>
        <small>stok sistem kurang saat hasil masuk</small>
      </button>
      <button type="button" class="kotak" :class="{ waspada: d.stok_menipis.length }" @click="emit('buka', 'stok')">
        <strong>{{ d.stok_menipis.length }}</strong><span>Barang di bawah stok minimum</span>
      </button>
      <button type="button" class="kotak" :class="{ kritis: ed30, waspada: !ed30 && d.akan_kedaluwarsa.length }" @click="emit('buka', 'stok')">
        <strong>{{ d.akan_kedaluwarsa.length }}</strong><span>Batch ED ≤ 90 hari</span>
        <small>{{ ed30 }} di antaranya ≤ 30 hari</small>
      </button>
      <component :is="bolehSuhu ? 'button' : 'div'" :type="bolehSuhu ? 'button' : undefined" class="kotak" :class="{ waspada: d.suhu_belum_diisi.length }"
        @click="bolehSuhu && emit('buka', 'suhu')">
        <strong>{{ d.suhu_belum_diisi.length }}</strong><span>Log suhu hari ini belum diisi</span>
        <small>sesi wajib pagi dan sore</small>
      </component>
      <div class="kotak" :class="{ waspada: d.karantina }">
        <strong>{{ d.karantina }}</strong><span>Batch dikarantina</span>
      </div>
    </div>

    <div class="dua-kolom">
      <section>
        <h2>Stok di bawah minimum</h2>
        <p v-if="!d.stok_menipis.length" class="kosong">Semua barang di atas stok minimum.</p>
        <div v-else class="gulir">
          <table class="tabel">
            <thead><tr><th>Barang</th><th class="angka">Tersedia</th><th class="angka">Minimum</th></tr></thead>
            <tbody>
              <tr v-for="b in d.stok_menipis" :key="b.barang_id">
                <td>{{ b.nama }} <span class="kode redup">{{ b.kode }}</span></td>
                <td class="angka"><span class="status" :class="Number(b.tersedia) ? 'waspada' : 'kritis'">{{ jumlah(b.tersedia) }} {{ b.satuan }}</span></td>
                <td class="angka">{{ jumlah(b.minimum) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2>Mendekati kedaluwarsa (≤ 90 hari)</h2>
        <p v-if="!d.akan_kedaluwarsa.length" class="kosong">Tidak ada batch yang mendekati ED.</p>
        <div v-else class="gulir">
          <table class="tabel">
            <thead><tr><th>Barang / lot</th><th>Lokasi</th><th class="angka">Sisa</th><th>ED</th></tr></thead>
            <tbody>
              <tr v-for="b in d.akan_kedaluwarsa" :key="b.batch_id">
                <td>{{ b.barang }} <span class="kode redup">{{ b.no_lot }}</span></td>
                <td>{{ b.lokasi }}</td>
                <td class="angka">{{ jumlah(b.qty) }} {{ b.satuan }}</td>
                <!-- T-08: tanggal di chip; sisa hari boleh turun ke baris berikutnya bila kolom sempit. -->
                <td><span class="status" :class="nadaEd(b.sisa_hari)">{{ tanggal(b.tgl_expired) }}</span>
                  <span class="sisa-hari">({{ b.sisa_hari < 0 ? 'lewat' : `${b.sisa_hari} hari` }})</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <div class="dua-kolom">
      <section>
        <h2>Log suhu belum diisi hari ini</h2>
        <p v-if="!suhuKosong.length" class="kosong">Semua lokasi sudah dicatat pagi dan sore.</p>
        <ul v-else class="daftar">
          <li v-for="[lokasi, sesi] in suhuKosong" :key="lokasi"><strong>{{ lokasi }}</strong>: {{ sesi.join(', ') }}</li>
        </ul>
        <h2 class="sela">Vial terbuka hampir habis masa stabil</h2>
        <p v-if="!d.vial_hampir_habis_stabil.length" class="kosong">Tidak ada vial yang habis masa stabil dalam 3 hari.</p>
        <ul v-else class="daftar">
          <li v-for="v in d.vial_hampir_habis_stabil" :key="v.buka_id">
            <strong>{{ v.barang }}</strong> lot {{ v.no_lot }}: pakai sampai {{ tanggal(v.tgl_kadaluarsa_buka) }}
            <span class="status" :class="v.sisa_hari <= 0 ? 'kritis' : 'waspada'">{{ v.sisa_hari <= 0 ? 'hari ini' : `${v.sisa_hari} hari lagi` }}</span>
          </li>
        </ul>
      </section>
      <section>
        <h2>Pemakaian tertunda</h2>
        <p class="bantuan">Hasil tetap tersimpan. Stok dipotong otomatis saat penerimaan barang berikutnya, atau ditutup oleh opname.</p>
        <p v-if="!d.pemakaian_tertunda.length" class="kosong">Tidak ada pemakaian tertunda.</p>
        <template v-else>
          <div class="gulir">
            <table class="tabel">
              <thead><tr><th>Waktu</th><th>Barang</th><th class="angka">Kurang</th><th>Jenis</th></tr></thead>
              <tbody>
                <tr v-for="t in tertundaTerbaru" :key="t.id">
                  <td class="waktu">{{ tanggalJam(t.created_at) }}</td><td>{{ t.barang }}</td>
                  <td class="angka">{{ jumlah(t.qty) }} {{ t.satuan }}</td><td>{{ NAMA_JENIS_MUTASI[t.jenis] ?? t.jenis }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <NButton v-if="d.pemakaian_tertunda.length > TERTUNDA_DITAMPILKAN" text type="primary" class="lihat-semua" @click="emit('buka', 'stok')">
            Lihat semua ({{ d.pemakaian_tertunda.length }}) di Stok
          </NButton>
        </template>
      </section>
    </div>

    <section class="bagian"><GrafikPemakaian :data="d.grafik" /></section>
  </div>
</template>

<style scoped>
.angka-utama { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0.7rem; margin-bottom: 1.4rem; }
.kotak {
  font: inherit; text-align: left; background: var(--page); border: 1px solid var(--rule); border-left: 4px solid var(--rule);
  border-radius: 4px; padding: 0.7rem 0.9rem; display: flex; flex-direction: column; gap: 0.1rem; color: var(--ink);
}
button.kotak { cursor: pointer; }
button.kotak:hover { background: var(--rule-2); }
.kotak strong { font-size: 1.7rem; font-weight: 900; line-height: 1.1; font-variant-numeric: tabular-nums; }
.kotak span { font-weight: 700; font-size: 0.9rem; }
.kotak small { color: var(--ink-3); font-size: 0.8rem; }
.kotak.kritis { border-left-color: var(--critical); }
.kotak.kritis strong { color: var(--critical); }
.kotak.waspada { border-left-color: var(--warning); }
.kotak.waspada strong { color: var(--warning-ink); }
/* T-08: dua kolom hanya bila masing-masing paling sedikit 22rem; di layar 1024 px kolom bertumpuk supaya tabel muat. */
.dua-kolom { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr)); gap: 1.6rem; margin-bottom: 1.4rem; }
.dua-kolom > section { min-width: 0; }
.gulir { overflow-x: auto; position: relative; }
.tabel .kode, .waktu, .sisa-hari { white-space: nowrap; }
.lihat-semua { margin-top: 0.6rem; }
.daftar { margin: 0; padding-left: 1.1rem; display: flex; flex-direction: column; gap: 0.3rem; }
.sela { margin-top: 1.2rem !important; }
</style>
