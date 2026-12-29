<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronDown, KeyRound, LogOut, PanelLeftClose, PanelLeftOpen, TestTubes } from 'lucide-vue-next'
import { useQuery } from '@tanstack/vue-query'
import { useSesi } from '@/stores/sesi'
import { get } from '@/api/client'
import { instrumentApi, statusDari } from '@/api/instruments'
import type { Peringatan } from '@/api/tipe'
import type { PeringatanInventory } from '@/api/inventory'
import { menuUntuk } from '@/router/menu'
import { NAMA_PERAN } from '@/lib/peran'
import AlarmProvider from '@/features/critical/AlarmProvider.vue'
import { FITUR_KRITIS_WA } from '@/features/critical/flag'
import { FITUR_DASHBOARD_BARU } from '@/features/dashboard/flag'
import { sembunyikanDiBanner, type IsiBanner } from '@/features/dashboard/sinyal'
import { KUNCI_STATUS_ALAT } from '@/features/koneksi-alat/useStatusAlat'
import JalurNotifikasi from './JalurNotifikasi.vue'
import { diHalamanTujuan, KUNCI_NOTIFIKASI_ALARM, urutkan, type ButirNotifikasi } from './jalurNotifikasi'

const sesi = useSesi()
const router = useRouter()
const rute = useRoute()
const peran = computed(() => sesi.pengguna?.peran)
const grup = computed(() => menuUntuk(peran.value))

// Eskalasi (temuan audit T9, T8): tampil di semua halaman untuk peran lab, diperbarui tiap menit.
const peringatan = ref<Peringatan | null>(null)
const lab = computed(() => !!peran.value && sesi.punyaPeran('ADMIN', 'ANALIS', 'DOKTER_PK'))
// Inventory: stok menipis, ED dekat, log suhu belum diisi, pemakaian tertunda (docs/12-inventory.md).
const inv = ref<PeringatanInventory | null>(null)
const bacaInv = computed(() => !!peran.value && sesi.punyaPeran('ADMIN', 'ANALIS', 'LOGISTIK'))
let jedaPeringatan: ReturnType<typeof setInterval> | undefined
async function muatPeringatan() {
  if (lab.value) {
    try { peringatan.value = await get<Peringatan>('/hasil/peringatan', { latar: true }) } catch { /* banner tidak wajib */ }
  }
  if (bacaInv.value) {
    try { inv.value = await get<PeringatanInventory>('/inventory/peringatan', { latar: true }) } catch { /* lencana tidak wajib */ }
  }
}
// Sesi bisa selesai dimuat setelah layout terpasang; muat begitu peran diketahui dan tiap pindah halaman.
watch([peran, () => rute.fullPath], ([v]) => { if (v) muatPeringatan() }, { immediate: true })
onMounted(() => { jedaPeringatan = setInterval(muatPeringatan, 60_000) })
onBeforeUnmount(() => clearInterval(jedaPeringatan))

// Keputusan 5 (24-12-2026): dengan flag dashboard dan menu "Nilai kritis" (kritis-wa), kritis terlambat pindah ke sana
// (lencana dan, sejak T-01, tujuan chip-nya).
const KRITIS_PINDAH = FITUR_DASHBOARD_BARU && FITUR_KRITIS_WA

// Jalur notifikasi satu baris (audit tata letak T-01, 29-12-2026): chip dari AlarmProvider (lewat provide) dan dari
// /hasil/peringatan di sini. Kalimat lengkap = teks banner lama apa adanya. Butir tampil bila ada isinya, kecuali
// (1) di Dashboard baru yang sudah menampilkannya (flag mati: selalu tampil) dan (2) di halaman tujuannya sendiri.
const dariAlarm = ref<ButirNotifikasi[]>([])
provide(KUNCI_NOTIFIKASI_ALARM, dariAlarm)
const tampilDiBanner = (isi: IsiBanner) => !!peringatan.value?.[isi] && !sembunyikanDiBanner(isi, rute.name)
const butirPeringatan = computed<ButirNotifikasi[]>(() => {
  const p = peringatan.value
  if (!p) return []
  const semua: ButirNotifikasi[] = [
    { kunci: 'kritis_terlambat', isi: 'kritis_terlambat', nada: 'kritis', ringkas: `Nilai kritis terlambat (${p.kritis_terlambat})`,
      kalimat: `${p.kritis_terlambat} nilai kritis belum dilaporkan lebih dari ${p.batas_menit} menit`,
      ke: KRITIS_PINDAH ? { name: 'nilai-kritis' } : { name: 'hasil', query: { tahap: 'isi' } } },
    { kunci: 'revisi_belum_disampaikan', isi: 'revisi_belum_disampaikan', nada: 'waspada',
      ringkas: `Koreksi belum disampaikan (${p.revisi_belum_disampaikan})`,
      kalimat: `${p.revisi_belum_disampaikan} koreksi hasil belum disampaikan ke pengirim`, ke: { name: 'hasil', query: { tahap: 'revisi' } } },
    { kunci: 'layanan_alat_mati', isi: 'layanan_alat_mati', nada: 'kritis', ringkas: 'Layanan alat mati',
      kalimat: 'Layanan alat tidak berjalan: hasil dari analyzer tidak masuk ke LIS', ke: { name: 'alat' } },
    { kunci: 'pesan_alat_perlu_tindakan', isi: 'pesan_alat_perlu_tindakan', nada: 'waspada',
      ringkas: `Pesan alat perlu tindakan (${p.pesan_alat_perlu_tindakan})`,
      kalimat: `${p.pesan_alat_perlu_tindakan} pesan dari alat perlu ditindaklanjuti`, ke: { name: 'alat' } },
  ]
  return semua.filter((b) => tampilDiBanner(b.isi!))
})
const butirJalur = computed(() => urutkan([...dariAlarm.value, ...butirPeringatan.value]).filter((b) => !diHalamanTujuan(b.ke, rute)))

// Flag dashboard baru: titik Alat lab juga untuk alat aktif yang terputus, dibaca dengan aturan halaman Alat lab
// (statusDari). Kunci query sama dengan halaman itu, jadi di sana tidak ada permintaan ganda. Flag mati: tidak dimuat.
const pantauAlat = computed(() => FITUR_DASHBOARD_BARU && lab.value)
const qAlat = useQuery({
  queryKey: KUNCI_STATUS_ALAT, queryFn: () => instrumentApi.status(true), enabled: pantauAlat, refetchInterval: 60_000, retry: 1,
})
const alatTerputus = computed(() => (pantauAlat.value
  ? (qAlat.data.value ?? []).filter((a) => a.aktif && statusDari(a).status === 'offline').length
  : 0))

interface Lencana { jumlah: number; nada: 'kritis' | 'waspada'; judul: string }
/** Angka di samping menu: pekerjaan yang menunggu di halaman itu. Satu angka tidak pernah tampil di dua menu. */
const lencana = computed<Record<string, Lencana | undefined>>(() => {
  const p = peringatan.value
  const i = inv.value
  const jumlahInv = i ? i.stok_menipis + i.kedaluwarsa_30_hari + i.suhu_belum_diisi + i.pemakaian_tertunda : 0
  const inventory: Lencana | undefined = i && jumlahInv ? {
    jumlah: jumlahInv,
    nada: i.pemakaian_tertunda ? 'kritis' : 'waspada',
    judul: `${i.stok_menipis} stok menipis, ${i.kedaluwarsa_30_hari} batch ED ≤ 30 hari, `
      + `${i.suhu_belum_diisi} log suhu belum diisi, ${i.pemakaian_tertunda} pemakaian tertunda`,
  } : undefined
  if (!p) return { inventory }
  const kritisDiHasil = KRITIS_PINDAH ? 0 : p.kritis_terlambat
  const hasil = kritisDiHasil + p.revisi_belum_disampaikan
  const putus = alatTerputus.value
  const pesan = p.pesan_alat_perlu_tindakan
  return {
    inventory,
    hasil: hasil ? {
      jumlah: hasil,
      nada: kritisDiHasil ? 'kritis' : 'waspada',
      judul: KRITIS_PINDAH
        ? `${p.revisi_belum_disampaikan} koreksi belum disampaikan`
        : `${p.kritis_terlambat} nilai kritis terlambat, ${p.revisi_belum_disampaikan} koreksi belum disampaikan`,
    } : undefined,
    'nilai-kritis': KRITIS_PINDAH && p.kritis_terlambat ? {
      jumlah: p.kritis_terlambat, nada: 'kritis', judul: `${p.kritis_terlambat} nilai kritis terlambat dilaporkan`,
    } : undefined,
    alat: p.layanan_alat_mati || pesan || putus ? {
      jumlah: pesan,
      nada: p.layanan_alat_mati || putus ? 'kritis' : 'waspada',
      judul: p.layanan_alat_mati
        ? 'Layanan alat tidak berjalan'
        : [putus ? `${putus} alat terputus` : '', pesan ? `${pesan} pesan alat perlu tindakan` : ''].filter(Boolean).join(', '),
    } : undefined,
  }
})

// Tanda "menu masih berlanjut di bawah" (audit tata letak T-02): tampil hanya bila menu bisa digulir ke bawah.
const nav = ref<HTMLElement | null>(null)
const lanjutBawah = ref(false)
function periksaGulirMenu() {
  const n = nav.value
  lanjutBawah.value = !!n && n.scrollTop + n.clientHeight < n.scrollHeight - 2
}
let pengamatMenu: ResizeObserver | undefined
onMounted(() => {
  periksaGulirMenu()
  if (typeof ResizeObserver !== 'undefined' && nav.value) {
    pengamatMenu = new ResizeObserver(periksaGulirMenu)
    pengamatMenu.observe(nav.value)
  }
})
onBeforeUnmount(() => pengamatMenu?.disconnect())
// Menu berubah (peran dimuat, lencana muncul): tinggi isi berubah tanpa mengubah ukuran nav.
watch([grup, lencana], () => nextTick(periksaGulirMenu), { deep: true })

// Menu ringkas (hanya ikon) di layar lebar; pilihan disimpan per peramban.
const KUNCI_RINGKAS = 'lis.menu.ringkas'
const ringkas = ref(localStorage.getItem(KUNCI_RINGKAS) === '1')
watch(ringkas, (v) => localStorage.setItem(KUNCI_RINGKAS, v ? '1' : '0'))

const inisial = computed(() =>
  (sesi.pengguna?.nama ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((k) => k[0]!.toUpperCase()).join(''))

async function keluar() {
  await sesi.keluar()
  router.push({ name: 'masuk' })
}
</script>

<template>
  <div class="kerangka" :class="{ ringkas }">
    <aside class="samping">
      <div class="kepala">
        <RouterLink to="/" class="merek" title="LIS – halaman awal">
          <span class="lambang"><TestTubes :size="20" :stroke-width="2" /></span>
          <span class="nama-merek">
            <strong>LIS</strong>
            <small>Sistem informasi laboratorium</small>
          </span>
        </RouterLink>
        <button type="button" class="ikon-tombol lipat" :aria-label="ringkas ? 'Lebarkan menu' : 'Ringkas menu'"
          :title="ringkas ? 'Lebarkan menu' : 'Ringkas menu'" @click="ringkas = !ringkas">
          <PanelLeftOpen v-if="ringkas" :size="18" /><PanelLeftClose v-else :size="18" />
        </button>
      </div>

      <div class="wadah-menu">
        <nav ref="nav" aria-label="Menu utama" @scroll.passive="periksaGulirMenu">
          <section v-for="g in grup" :key="g.kelompok" class="grup" :aria-labelledby="`grup-${g.kelompok}`">
            <h2 :id="`grup-${g.kelompok}`" class="judul-grup">{{ g.judul }}</h2>
            <RouterLink v-for="m in g.item" :key="m.nama" :to="{ name: m.nama }" class="tautan"
              :title="`${m.label}: ${m.keterangan}`">
              <component :is="m.ikon" class="ikon" :size="20" :stroke-width="1.75" aria-hidden="true" />
              <span class="teks">
                <span class="label">{{ m.label }}</span>
                <span class="ket">{{ m.keterangan }}</span>
              </span>
              <span v-if="lencana[m.nama]" class="lencana" :class="[lencana[m.nama]!.nada, { titik: !lencana[m.nama]!.jumlah }]" :title="lencana[m.nama]!.judul">
                <template v-if="lencana[m.nama]!.jumlah">{{ lencana[m.nama]!.jumlah > 99 ? '99+' : lencana[m.nama]!.jumlah }}</template>
                <span class="sr">{{ lencana[m.nama]!.judul }}</span>
              </span>
            </RouterLink>
          </section>
        </nav>
        <!-- Tanda bahwa menu masih berlanjut di bawah (T-02). Menu tetap bisa digulir dan dicapai dengan Tab. -->
        <div v-if="lanjutBawah" class="lanjut-menu" aria-hidden="true"><ChevronDown :size="16" /></div>
      </div>

      <div class="akun">
        <div class="siapa">
          <span class="avatar" aria-hidden="true">{{ inisial }}</span>
          <span class="teks">
            <strong>{{ sesi.pengguna?.nama }}</strong>
            <span>{{ peran ? NAMA_PERAN[peran] : '' }}</span>
          </span>
        </div>
        <div class="aksi-akun">
          <RouterLink :to="{ name: 'ganti-password' }" class="aksi" title="Ganti password">
            <KeyRound :size="16" aria-hidden="true" /><span class="teks">Ganti password</span>
          </RouterLink>
          <button type="button" class="aksi" title="Keluar" @click="keluar">
            <LogOut :size="16" aria-hidden="true" /><span class="teks">Keluar</span>
          </button>
        </div>
      </div>
    </aside>

    <main class="isi">
      <AlarmProvider />
      <JalurNotifikasi :butir="butirJalur" />
      <slot />
    </main>
  </div>
</template>

<style scoped>
/* Aplikasi khusus komputer: lebar minimum 1024px (monitor lama), di bawah itu halaman bergulir mendatar. */
.kerangka { --lebar-menu: 248px; display: grid; grid-template-columns: var(--lebar-menu) minmax(0, 1fr); min-height: 100vh; min-width: 1024px; }
.kerangka.ringkas { --lebar-menu: 68px; }

/* Panel samping */
.samping {
  background: var(--ink); color: #dfe7e5; display: flex; flex-direction: column; gap: 0.4rem;
  padding: 0.9rem 0.6rem 0.8rem; position: sticky; top: 0; height: 100vh; z-index: 20;
}
.kepala { display: flex; align-items: center; justify-content: space-between; gap: 0.25rem; padding: 0 0.15rem 0.6rem; }
.merek { display: flex; align-items: center; gap: 0.6rem; color: #fff; text-decoration: none; min-width: 0; border-radius: 6px; }
.lambang {
  flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 8px;
  background: #7fb3d8; color: var(--ink);
}
.nama-merek { display: flex; flex-direction: column; line-height: 1.1; min-width: 0; }
.nama-merek strong { font-weight: 900; font-size: 1.2rem; letter-spacing: 0.03em; }
.nama-merek small { font-size: 0.72rem; color: #9fb0ad; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.ikon-tombol {
  position: relative; display: grid; place-items: center; width: 34px; height: 34px; flex: none;
  background: none; border: 0; border-radius: 6px; color: inherit; cursor: pointer;
}
.ikon-tombol:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }

.wadah-menu { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }
nav {
  display: flex; flex-direction: column; gap: 0.8rem; flex: 1; overflow-y: auto; overflow-x: hidden; padding-right: 2px;
  /* Tautan yang difokus dengan Tab tidak berhenti di bawah tanda gulir. */
  scroll-padding-bottom: 28px;
}
/* Gradasi + panah di tepi bawah menu selama masih ada menu di bawahnya (T-02). Tidak bisa diklik: menu di
   bawahnya tetap bisa diklik dan digulir. */
.lanjut-menu {
  position: absolute; left: 0; right: 0; bottom: 0; height: 28px; display: grid; place-items: end center; padding-bottom: 2px;
  background: linear-gradient(to bottom, rgba(29, 43, 42, 0), var(--ink) 80%); color: #9fb0ad; pointer-events: none;
}
.grup { display: flex; flex-direction: column; gap: 2px; }
.judul-grup { font-size: 0.74rem; font-weight: 700; color: #8fa3a0; padding: 0 0.65rem 0.2rem; letter-spacing: 0.01em; }

.tautan {
  position: relative; display: flex; align-items: center; gap: 0.7rem; padding: 0.5rem 0.65rem; border-radius: 6px;
  color: inherit; text-decoration: none; min-height: 48px;
}
.tautan:hover { background: rgba(255, 255, 255, 0.06); color: #fff; }
.tautan.router-link-active { background: rgba(127, 179, 216, 0.16); color: #fff; }
.tautan.router-link-active::before {
  content: ''; position: absolute; left: -0.6rem; top: 8px; bottom: 8px; width: 3px; border-radius: 0 3px 3px 0; background: #7fb3d8;
}
.tautan.router-link-active .ikon { color: #a9cde6; }
.ikon { flex: none; color: #b9c8c5; }
.teks { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.label { font-weight: 700; line-height: 1.25; }
.ket { font-size: 0.76rem; color: #9fb0ad; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.lencana {
  flex: none; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; display: grid; place-items: center;
  font-size: 0.75rem; font-weight: 900; line-height: 1;
}
.lencana.kritis { background: var(--critical); color: #fff; }
.lencana.waspada { background: var(--warning); color: #3d2a00; }
.lencana.titik { min-width: 10px; width: 10px; height: 10px; padding: 0; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* Akun */
.akun { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.7rem 0.15rem 0; border-top: 1px solid rgba(255, 255, 255, 0.12); font-size: 0.86rem; }
.siapa { display: flex; align-items: center; gap: 0.6rem; padding: 0 0.45rem; min-width: 0; }
.avatar {
  flex: none; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center;
  background: rgba(255, 255, 255, 0.12); color: #fff; font-weight: 900; font-size: 0.8rem;
}
.siapa .teks span { color: #9fb0ad; font-size: 0.8rem; }
.siapa strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.aksi-akun { display: flex; gap: 0.35rem; }
.aksi {
  flex: 1; display: flex; align-items: center; justify-content: center; gap: 0.4rem; padding: 0.4rem 0.5rem;
  background: none; border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 6px; color: #dfe7e5;
  font: inherit; font-size: 0.8rem; cursor: pointer; text-decoration: none; white-space: nowrap;
}
.aksi:hover { border-color: rgba(255, 255, 255, 0.5); color: #fff; }
.aksi .teks { flex: none; }

/* Mode ringkas: hanya ikon, label muncul sebagai tooltip. */
.ringkas .nama-merek, .ringkas .teks, .ringkas .judul-grup { display: none; }
.ringkas .kepala { flex-direction: column; gap: 0.5rem; }
.ringkas .tautan { justify-content: center; padding: 0.5rem; }
.ringkas .grup + .grup { border-top: 1px solid rgba(255, 255, 255, 0.1); padding-top: 0.6rem; }
.ringkas .lencana { position: absolute; top: 4px; right: 4px; min-width: 18px; height: 18px; font-size: 0.68rem; padding: 0 4px; }
.ringkas .lencana.titik { min-width: 10px; height: 10px; padding: 0; top: 7px; right: 7px; }
.ringkas .siapa { justify-content: center; padding: 0; }
.ringkas .aksi-akun { flex-direction: column; }

/* Monitor pendek (mis. 1366x768): keterangan disembunyikan agar semua menu admin muat tanpa gulir. */
@media (max-height: 900px) {
  .ket { display: none; }
  .tautan { min-height: 40px; padding-block: 0.4rem; }
  nav { gap: 0.55rem; }
}
/* Layar setinggi 768 px dengan semua menu fitur baru (T-02): tautan dan jarak antargrup dirapatkan supaya menu
   berlencana (Inventory) tetap terlihat tanpa menggulir. Sisanya (Administrasi) ditandai lanjut-menu. */
@media (max-height: 800px) {
  .samping { padding-top: 0.7rem; gap: 0.3rem; }
  .kepala { padding-bottom: 0.4rem; }
  .tautan { min-height: 36px; padding-block: 0.3rem; }
  nav { gap: 0.4rem; }
  .judul-grup { padding-bottom: 0.1rem; }
}

.isi { padding: 1.5rem 2rem 3rem; min-width: 0; }

/* Halaman yang dicetak langsung (mis. Laporan): hanya isi, tanpa menu dan banner (jalur notifikasi menyembunyikan
   dirinya sendiri saat dicetak). */
@media print {
  .kerangka { display: block; min-width: 0; }
  .samping { display: none !important; }
}
</style>
