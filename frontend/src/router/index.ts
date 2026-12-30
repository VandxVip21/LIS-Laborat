import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import type { Peran } from '@/api/tipe'
import { useSesi } from '@/stores/sesi'
import { peranBoleh } from '@/lib/peran'
import { halamanAwal } from './menu'
import { FITUR_KRITIS_WA, PERAN_DAFTAR } from '@/features/critical/flag'
import { FITUR_DASHBOARD_BARU } from '@/features/dashboard/flag'

declare module 'vue-router' {
  interface RouteMeta {
    peran?: Peran[]
    publik?: boolean
    polos?: boolean
    judul?: string
    /** Judul tab dipakai apa adanya, tanpa akhiran "– LIS" (halaman dokter: judul umum tanpa data pasien). */
    judulPersis?: boolean
  }
}

const SEMUA: Peran[] = ['ADMIN', 'SAMPLING', 'ANALIS', 'DOKTER_PK', 'KASIR']
const LAB: Peran[] = ['ADMIN', 'ANALIS', 'DOKTER_PK']
const INV_BACA: Peran[] = ['ADMIN', 'ANALIS', 'LOGISTIK']

const routes: RouteRecordRaw[] = [
  { path: '/masuk', name: 'masuk', component: () => import('@/views/MasukView.vue'), meta: { publik: true, polos: true, judul: 'Masuk' } },
  { path: '/ganti-password', name: 'ganti-password', component: () => import('@/views/GantiPasswordView.vue'), meta: { polos: true, judul: 'Ganti password' } },
  { path: '/v/:kode', name: 'verifikasi', component: () => import('@/views/VerifikasiView.vue'), props: true, meta: { publik: true, polos: true, judul: 'Verifikasi hasil' } },
  { path: '/', name: 'beranda', redirect: () => ({ name: halamanAwal(useSesi().pengguna?.peran ?? 'KASIR') }) },
  { path: '/registrasi', name: 'registrasi', component: () => import('@/views/RegistrasiView.vue'), meta: { peran: ['ADMIN', 'SAMPLING', 'ANALIS', 'KASIR'], judul: 'Registrasi' } },
  { path: '/order', name: 'order', component: () => import('@/views/OrderDaftarView.vue'), meta: { peran: SEMUA, judul: 'Daftar order' } },
  { path: '/order/:id', name: 'order-detail', component: () => import('@/views/OrderDetailView.vue'), props: true, meta: { peran: SEMUA, judul: 'Order' } },
  { path: '/sampling', name: 'sampling', component: () => import('@/views/SamplingView.vue'), meta: { peran: ['ADMIN', 'SAMPLING', 'ANALIS'], judul: 'Sampling' } },
  { path: '/penerimaan', name: 'penerimaan', component: () => import('@/views/PenerimaanView.vue'), meta: { peran: ['ADMIN', 'ANALIS'], judul: 'Penerimaan sampel' } },
  { path: '/penyimpanan', name: 'penyimpanan', component: () => import('@/views/PenyimpananView.vue'), meta: { peran: ['ADMIN', 'ANALIS'], judul: 'Penyimpanan sampel' } },
  { path: '/qc', name: 'qc', component: () => import('@/views/QcView.vue'), meta: { peran: LAB, judul: 'QC harian' } },
  { path: '/alat', name: 'alat', component: () => import('@/views/AlatView.vue'), meta: { peran: LAB, judul: 'Alat lab' } },
  { path: '/hasil', name: 'hasil', component: () => import('@/views/HasilDaftarView.vue'), meta: { peran: LAB, judul: 'Hasil' } },
  { path: '/hasil/order/:id', name: 'hasil-order', component: () => import('@/views/HasilOrderView.vue'), props: true, meta: { peran: LAB, judul: 'Input hasil' } },
  { path: '/cetak/label/:id', name: 'cetak-label', component: () => import('@/views/cetak/LabelCetak.vue'), props: true, meta: { peran: ['ADMIN', 'SAMPLING', 'ANALIS'], polos: true, judul: 'Label' } },
  { path: '/cetak/hasil/:id', name: 'cetak-hasil', component: () => import('@/views/cetak/HasilCetak.vue'), props: true, meta: { peran: SEMUA, polos: true, judul: 'Hasil laboratorium' } },
  { path: '/master/:entitas?', name: 'master', component: () => import('@/views/master/MasterView.vue'), props: true, meta: { peran: ['ADMIN'], judul: 'Master data' } },
  { path: '/users', name: 'users', component: () => import('@/views/master/UserView.vue'), meta: { peran: ['ADMIN'], judul: 'Pengguna' } },
  { path: '/pengaturan', name: 'pengaturan', component: () => import('@/views/master/PengaturanView.vue'), meta: { peran: ['ADMIN'], judul: 'Pengaturan' } },
  { path: '/inventory/:halaman?', name: 'inventory', component: () => import('@/views/inventory/InventoryView.vue'), props: true, meta: { peran: INV_BACA, judul: 'Inventory' } },
  { path: '/cetak/inventory/label/:kode', name: 'cetak-label-batch', component: () => import('@/views/cetak/LabelBatchCetak.vue'), props: true, meta: { peran: INV_BACA, polos: true, judul: 'Label batch' } },
  { path: '/cetak/inventory/vial/:id', name: 'cetak-label-vial', component: () => import('@/views/cetak/LabelVialCetak.vue'), props: true, meta: { peran: INV_BACA, polos: true, judul: 'Label vial dibuka' } },
  { path: '/cetak/inventory/berita-acara/:id', name: 'cetak-berita-acara', component: () => import('@/views/cetak/BeritaAcaraCetak.vue'), props: true, meta: { peran: ['ADMIN', 'KOORDINATOR'], polos: true, judul: 'Berita acara pemusnahan' } },
  { path: '/cetak/inventory/suhu/:lokasi/:bulan', name: 'cetak-rekap-suhu', component: () => import('@/views/cetak/RekapSuhuCetak.vue'), props: true, meta: { peran: INV_BACA, polos: true, judul: 'Rekap log suhu' } },
  { path: '/cetak/inventory/laporan/:jenis', name: 'cetak-laporan-inventory', component: () => import('@/views/cetak/LaporanInventoryCetak.vue'), props: true, meta: { peran: ['ADMIN', 'KOORDINATOR', 'LOGISTIK'], polos: true, judul: 'Laporan inventory' } },
  // Tampilan baru di balik feature flag (features/dashboard/flag.ts); flag mati = halaman lama apa adanya.
  { path: '/dashboard', name: 'dashboard', component: () => (FITUR_DASHBOARD_BARU ? import('@/features/dashboard/DashboardBaru.vue')
    : import('@/views/DashboardView.vue')), meta: { peran: SEMUA, judul: 'Dashboard' } },
  // Di balik feature flag sampai backend menyediakan /critical-cases (frontend/docs/api-requests.md).
  ...(FITUR_KRITIS_WA ? [{ path: '/nilai-kritis', name: 'nilai-kritis', component: () => import('@/views/NilaiKritisView.vue'),
    meta: { peran: PERAN_DAFTAR, judul: 'Nilai kritis' } } satisfies RouteRecordRaw] : []),
  // Halaman dokter dari tautan WhatsApp. Publik (akses lewat OTP), tanpa layout lab. Berbeda dari /v/:kode (verifikasi QR).
  ...(FITUR_KRITIS_WA ? [{ path: '/validasi/:token', name: 'validasi-dokter', component: () => import('@/views/ValidasiDokterView.vue'),
    props: true, meta: { publik: true, polos: true, judul: 'Validasi hasil lab', judulPersis: true } } satisfies RouteRecordRaw] : []),
  { path: '/laporan', name: 'laporan', component: () => import('@/views/LaporanView.vue'), meta: { peran: ['ADMIN', 'DOKTER_PK', 'KOORDINATOR'], judul: 'Laporan' } },
  { path: '/pasien-ganda', name: 'pasien-ganda', component: () => import('@/views/master/PasienGandaView.vue'), meta: { peran: ['ADMIN'], judul: 'Pasien ganda' } },
  { path: '/audit', name: 'audit', component: () => import('@/views/AuditView.vue'), meta: { peran: ['ADMIN'], judul: 'Audit log' } },
  { path: '/:rest(.*)*', name: 'tidak-ada', redirect: { name: 'beranda' } },
]

export const router = createRouter({ history: createWebHistory(), routes })

router.beforeEach(async (to) => {
  // Halaman publik selain masuk (verifikasi QR) tidak memeriksa sesi sama sekali.
  if (to.meta.publik && to.name !== 'masuk') return true
  const sesi = useSesi()
  if (!sesi.dimuat) await sesi.muat()
  if (to.meta.publik) return sesi.pengguna && to.name === 'masuk' ? { name: 'beranda' } : true
  if (!sesi.pengguna) return { name: 'masuk', query: { kembali: to.fullPath } }
  if (sesi.pengguna.wajib_ganti_password && to.name !== 'ganti-password') return { name: 'ganti-password' }
  if (to.meta.peran && !peranBoleh(sesi.pengguna.peran, to.meta.peran)) return { name: halamanAwal(sesi.pengguna.peran) }
  return true
})

router.afterEach((to) => {
  document.title = to.meta.judul ? (to.meta.judulPersis ? to.meta.judul : `${to.meta.judul} – LIS`) : 'LIS'
})
