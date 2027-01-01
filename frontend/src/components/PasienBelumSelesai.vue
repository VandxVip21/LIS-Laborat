<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { get } from '@/api/client'
import type { OrderRingkas, Peran } from '@/api/tipe'
import { jam, tanggal } from '@/lib/format'
import { belumSelesaiKemarin, kelompokkan, lamaMenunggu, tanggalSerahTerima } from '@/lib/serahTerima'

/**
 * Serah terima shift: semua pasien kemarin dan hari ini yang belum selesai, per tahap.
 * Tahap milik peran yang login ditaruh paling atas dan terbuka; tahap lain bisa dibuka.
 * Order yang lebih lama dari kemarin tidak ikut: API daftar order hanya per tanggal.
 */
const props = defineProps<{ peran: Peran }>()
/** Pasien dengan order kemarin yang belum selesai, per No. RM (null = gagal dimuat); dipakai Dashboard baru selama backend belum mengirimnya. */
const emit = defineEmits<{ jumlahKemarin: [jumlah: number | null] }>()
const router = useRouter()

const data = ref<OrderRingkas[]>([])
const galat = ref('')
const dimuat = ref(false)
const sekarang = ref(new Date())
const hari = ref(tanggalSerahTerima(new Date()))
let jeda: ReturnType<typeof setInterval>

async function muat(latar = false) {
  const kini = new Date()
  const tgl = tanggalSerahTerima(kini)
  try {
    const per = await Promise.all(tgl.map((t) => get<OrderRingkas[]>(`/order?tanggal=${t}`, { latar })))
    data.value = per.flat()
    hari.value = tgl
    sekarang.value = kini
    galat.value = ''
  } catch (e) {
    galat.value = (e as Error).message
  } finally {
    dimuat.value = true
  }
}
onMounted(() => { muat(); jeda = setInterval(() => muat(true), 60_000) })
onBeforeUnmount(() => clearInterval(jeda))

watch([data, galat, dimuat], () => {
  if (dimuat.value) emit('jumlahKemarin', galat.value ? null : belumSelesaiKemarin(data.value, hari.value[0]))
})

const grup = computed(() => kelompokkan(data.value, props.peran))
const adaMilik = computed(() => grup.value.some((g) => g.milikSaya))
const jumlahBelum = computed(() => new Set(grup.value.filter((g) => g.kunci !== 'lunas').flatMap((g) => g.order.map((o) => o.id))).size)

/** Jam order; order kemarin diberi tanggal supaya tidak tertukar dengan hari ini. */
function waktu(o: OrderRingkas) {
  return tanggal(o.tgl_order) === tanggal(hari.value[1]) ? jam(o.tgl_order) : `${tanggal(o.tgl_order)} ${jam(o.tgl_order)}`
}
const buka = (o: OrderRingkas) => router.push({ name: 'order-detail', params: { id: o.id } })
</script>

<template>
  <section class="panel serah" aria-labelledby="judul-serah">
    <header class="kepala">
      <h2 id="judul-serah">Pasien belum selesai</h2>
      <p v-if="dimuat && !galat" class="redup">
        {{ jumlahBelum }} pasien dari order {{ tanggal(hari[0]) }} dan {{ tanggal(hari[1]) }}. Diperbarui otomatis tiap menit.
      </p>
    </header>
    <p v-if="galat" class="galat" role="alert">{{ galat }}</p>
    <p v-else-if="dimuat && !grup.length" class="kosong">Semua order kemarin dan hari ini sudah selesai. Tidak ada yang perlu diteruskan.</p>

    <details v-for="g in grup" :key="g.kunci" class="tahap" :class="{ milik: g.milikSaya }" :open="g.milikSaya || !adaMilik">
      <summary>
        <span class="nama-tahap">{{ g.label }}</span>
        <span v-if="g.milikSaya" class="tanda">Tugas Anda</span>
        <strong class="jumlah">{{ g.order.length }}</strong>
      </summary>
      <p class="redup ket">{{ g.keterangan }}</p>
      <div class="gulir">
        <table class="tabel">
          <thead>
            <tr>
              <th class="k-lab">No. lab</th><th class="k-pasien">Pasien</th><th>Pemeriksaan</th><th class="k-asal">Asal</th>
              <th class="k-waktu">Order</th><th class="k-waktu kanan">Menunggu</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="o in g.order" :key="o.id" @click="buka(o)">
              <td class="nowrap">
                <RouterLink :to="{ name: 'order-detail', params: { id: o.id } }" @click.stop>{{ o.no_lab }}</RouterLink>
                <span v-if="o.prioritas === 'CITO'" class="cito"> CITO</span>
              </td>
              <td>{{ o.pasien_nama }}<span class="redup rm">{{ o.no_rm }}</span></td>
              <td class="pemeriksaan">{{ o.pemeriksaan || '-' }}</td>
              <td>{{ o.unit_nama ?? '-' }}</td>
              <td class="nowrap angka">{{ waktu(o) }}</td>
              <td class="kanan nowrap angka">{{ lamaMenunggu(o.tgl_order, sekarang) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </section>
</template>

<style scoped>
.serah { padding: 0.9rem 1.1rem; margin-bottom: 1rem; }
.kepala { display: flex; align-items: baseline; gap: 0.8rem; flex-wrap: wrap; margin-bottom: 0.6rem; }
.kepala h2, .kepala p { margin: 0; }
.kosong { margin: 0.3rem 0 0; color: var(--ink-2); }
.galat { color: var(--critical); }
.tahap { border-top: 1px solid var(--rule); }
.tahap.milik { border-left: 4px solid var(--steel); padding-left: 0.7rem; background: var(--steel-bg); }
.tahap + .tahap.milik, .tahap.milik + .tahap { margin-top: 0.4rem; }
summary { display: flex; align-items: center; gap: 0.6rem; padding: 0.55rem 0; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary::before { content: '▸'; color: var(--ink-3); width: 0.8rem; }
details[open] > summary::before { content: '▾'; }
.nama-tahap { font-weight: 700; }
.tanda { font-size: 0.78rem; font-weight: 700; color: var(--steel); border: 1px solid var(--steel); border-radius: 4px; padding: 0 0.35rem; }
.jumlah { margin-left: auto; font-size: 1.15rem; font-variant-numeric: tabular-nums; }
.ket { margin: -0.2rem 0 0.4rem 1.4rem; font-size: 0.88rem; }
.gulir { overflow-x: auto; padding-bottom: 0.6rem; }
/* Lebar kolom tetap supaya kolom semua tahap sejajar saat dibaca dari atas ke bawah. */
.tabel { width: 100%; min-width: 760px; table-layout: fixed; border-collapse: collapse; background: var(--surface); }
.k-lab { width: 9.5rem; }
.k-pasien { width: 22%; }
.k-asal { width: 16%; }
.k-waktu { width: 7.5rem; }
.tabel th { text-align: left; font-weight: 700; color: var(--ink-2); border-bottom: 1px solid var(--rule); padding: 0.35rem 0.5rem; font-size: 0.86rem; }
.tabel td { padding: 0.4rem 0.5rem; border-bottom: 1px solid var(--rule-2); vertical-align: top; }
.tabel tbody tr { cursor: pointer; }
.tabel tbody tr:hover { background: var(--rule-2); }
.rm { display: block; font-size: 0.82rem; }
.nowrap { white-space: nowrap; }
.angka { font-variant-numeric: tabular-nums; }
.kanan { text-align: right; }
</style>
