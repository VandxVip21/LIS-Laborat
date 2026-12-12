import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import type { Peran } from '@/api/tipe'
import { useSesi } from '@/stores/sesi'
import { halamanAwal } from './menu'

declare module 'vue-router' {
  interface RouteMeta {
    peran?: Peran[]
    publik?: boolean
    polos?: boolean
    judul?: string
  }
}

const SEMUA: Peran[] = ['ADMIN', 'SAMPLING', 'ANALIS', 'DOKTER_PK', 'KASIR']
const LAB: Peran[] = ['ADMIN', 'ANALIS', 'DOKTER_PK']

const routes: RouteRecordRaw[] = [
  { path: '/masuk', name: 'masuk', component: () => import('@/views/MasukView.vue'), meta: { publik: true, polos: true, judul: 'Masuk' } },
  { path: '/ganti-password', name: 'ganti-password', component: () => import('@/views/GantiPasswordView.vue'), meta: { polos: true, judul: 'Ganti password' } },
  { path: '/v/:kode', name: 'verifikasi', component: () => import('@/views/VerifikasiView.vue'), props: true, meta: { publik: true, polos: true, judul: 'Verifikasi hasil' } },
  { path: '/keamanan/mfa', name: 'mfa', component: () => import('@/views/MfaView.vue'), meta: { polos: true, judul: 'Verifikasi dua langkah' } },
  { path: '/', name: 'beranda', redirect: () => ({ name: halamanAwal(useSesi().pengguna?.peran ?? 'KASIR') }) },
  { path: '/registrasi', name: 'registrasi', component: () => import('@/views/RegistrasiView.vue'), meta: { peran: ['ADMIN', 'SAMPLING', 'ANALIS', 'KASIR'], judul: 'Registrasi' } },
  { path: '/order', name: 'order', component: () => import('@/views/OrderDaftarView.vue'), meta: { peran: SEMUA, judul: 'Daftar order' } },
  { path: '/order/:id', name: 'order-detail', component: () => import('@/views/OrderDetailView.vue'), props: true, meta: { peran: SEMUA, judul: 'Order' } },
  { path: '/sampling', name: 'sampling', component: () => import('@/views/SamplingView.vue'), meta: { peran: ['ADMIN', 'SAMPLING', 'ANALIS'], judul: 'Sampling' } },
  { path: '/penerimaan', name: 'penerimaan', component: () => import('@/views/PenerimaanView.vue'), meta: { peran: ['ADMIN', 'ANALIS'], judul: 'Penerimaan sampel' } },
  { path: '/penyimpanan', name: 'penyimpanan', component: () => import('@/views/PenyimpananView.vue'), meta: { peran: ['ADMIN', 'ANALIS'], judul: 'Penyimpanan sampel' } },
  { path: '/qc', name: 'qc', component: () => import('@/views/QcView.vue'), meta: { peran: LAB, judul: 'QC harian' } },
  { path: '/hasil', name: 'hasil', component: () => import('@/views/HasilDaftarView.vue'), meta: { peran: LAB, judul: 'Hasil' } },
  { path: '/hasil/order/:id', name: 'hasil-order', component: () => import('@/views/HasilOrderView.vue'), props: true, meta: { peran: LAB, judul: 'Input hasil' } },
  { path: '/cetak/label/:id', name: 'cetak-label', component: () => import('@/views/cetak/LabelCetak.vue'), props: true, meta: { peran: ['ADMIN', 'SAMPLING', 'ANALIS'], polos: true, judul: 'Label' } },
  { path: '/cetak/hasil/:id', name: 'cetak-hasil', component: () => import('@/views/cetak/HasilCetak.vue'), props: true, meta: { peran: SEMUA, polos: true, judul: 'Hasil laboratorium' } },
  { path: '/master/:entitas?', name: 'master', component: () => import('@/views/master/MasterView.vue'), props: true, meta: { peran: ['ADMIN'], judul: 'Master data' } },
  { path: '/users', name: 'users', component: () => import('@/views/master/UserView.vue'), meta: { peran: ['ADMIN'], judul: 'Pengguna' } },
  { path: '/pengaturan', name: 'pengaturan', component: () => import('@/views/master/PengaturanView.vue'), meta: { peran: ['ADMIN'], judul: 'Pengaturan' } },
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
  if (!sesi.pengguna.wajib_ganti_password && sesi.pengguna.wajib_mfa && !sesi.pengguna.mfa_aktif && to.name !== 'mfa') return { name: 'mfa' }
  if (to.meta.peran && !to.meta.peran.includes(sesi.pengguna.peran)) return { name: halamanAwal(sesi.pengguna.peran) }
  return true
})

router.afterEach((to) => {
  document.title = to.meta.judul ? `${to.meta.judul} – LIS` : 'LIS'
})
