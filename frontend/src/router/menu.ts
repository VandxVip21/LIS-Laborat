import type { Component } from 'vue'
import {
  ChartSpline, ClipboardCheck, ClipboardPlus, Database, FileText, FileBarChart, History, LayoutDashboard, Microscope,
  PackageOpen, Refrigerator, ScanBarcode, Settings, Siren, Syringe, UserRoundSearch, Users,
} from 'lucide-vue-next'
import { FITUR_KRITIS_WA, PERAN_DAFTAR } from '@/features/critical/flag'
import type { Peran } from '@/api/tipe'
import { peranBoleh } from '@/lib/peran'

export type Kelompok = 'beranda' | 'pra' | 'analitik' | 'pasca' | 'mutu' | 'logistik' | 'admin'

export interface ItemMenu {
  nama: string
  label: string
  peran: Peran[]
  keterangan: string
  ikon: Component
  kelompok: Kelompok
}

const SEMUA: Peran[] = ['ADMIN', 'SAMPLING', 'ANALIS', 'DOKTER_PK', 'KASIR']
const LAB: Peran[] = ['ADMIN', 'ANALIS', 'DOKTER_PK']

/** Judul kelompok mengikuti tahapan mutu laboratorium: pra-analitik, analitik, pasca-analitik. */
export const JUDUL_KELOMPOK: Record<Kelompok, string> = {
  beranda: 'Beranda',
  pra: 'Pra-analitik',
  analitik: 'Analitik',
  pasca: 'Pasca-analitik',
  mutu: 'Mutu dan laporan',
  logistik: 'Logistik lab',
  admin: 'Administrasi',
}

/** Urutan mengikuti alur kerja lab, dari pasien datang sampai hasil keluar. */
export const MENU: ItemMenu[] = [
  // Halaman awal setelah login: pasien yang belum selesai, untuk serah terima shift. Logistik tidak menangani pasien.
  { nama: 'dashboard', label: 'Dashboard', peran: SEMUA, keterangan: 'Pasien belum selesai, serah terima shift', ikon: LayoutDashboard, kelompok: 'beranda' },
  { nama: 'registrasi', label: 'Registrasi', peran: ['ADMIN', 'SAMPLING', 'ANALIS', 'KASIR'], keterangan: 'Pasien dan order baru', ikon: ClipboardPlus, kelompok: 'pra' },
  { nama: 'sampling', label: 'Sampling', peran: ['ADMIN', 'SAMPLING', 'ANALIS'], keterangan: 'Ambil sampel, cetak label', ikon: Syringe, kelompok: 'pra' },
  { nama: 'penerimaan', label: 'Penerimaan', peran: ['ADMIN', 'ANALIS'], keterangan: 'Scan tabung masuk lab', ikon: ScanBarcode, kelompok: 'pra' },
  { nama: 'qc', label: 'QC harian', peran: LAB, keterangan: 'Kontrol mutu sebelum rilis', ikon: ChartSpline, kelompok: 'analitik' },
  { nama: 'alat', label: 'Alat lab', peran: LAB, keterangan: 'Analyzer, hasil masuk', ikon: Microscope, kelompok: 'analitik' },
  { nama: 'hasil', label: 'Hasil', peran: LAB, keterangan: 'Isi, verifikasi, validasi', ikon: ClipboardCheck, kelompok: 'analitik' },
  ...(FITUR_KRITIS_WA
    ? [{ nama: 'nilai-kritis', label: 'Nilai kritis', peran: PERAN_DAFTAR, keterangan: 'Alarm, lapor, validasi dokter', ikon: Siren, kelompok: 'analitik' } as ItemMenu]
    : []),
  { nama: 'order', label: 'Daftar order', peran: SEMUA, keterangan: 'Cari order, cetak hasil', ikon: FileText, kelompok: 'pasca' },
  { nama: 'penyimpanan', label: 'Penyimpanan', peran: ['ADMIN', 'ANALIS'], keterangan: 'Simpan dan musnahkan sampel', ikon: Refrigerator, kelompok: 'pasca' },
  { nama: 'laporan', label: 'Laporan', peran: ['ADMIN', 'DOKTER_PK', 'KOORDINATOR'], keterangan: 'TAT, volume, penolakan', ikon: FileBarChart, kelompok: 'mutu' },
  { nama: 'inventory', label: 'Inventory', peran: ['ADMIN', 'ANALIS', 'LOGISTIK'], keterangan: 'Reagen, BMHP, suhu', ikon: PackageOpen, kelompok: 'logistik' },
]

export const MENU_ADMIN: ItemMenu[] = [
  { nama: 'master', label: 'Master data', peran: ['ADMIN'], keterangan: 'Pemeriksaan, dokter, alat', ikon: Database, kelompok: 'admin' },
  { nama: 'users', label: 'Pengguna', peran: ['ADMIN'], keterangan: 'Akun dan peran', ikon: Users, kelompok: 'admin' },
  { nama: 'pasien-ganda', label: 'Pasien ganda', peran: ['ADMIN'], keterangan: 'Gabung data pasien', ikon: UserRoundSearch, kelompok: 'admin' },
  { nama: 'pengaturan', label: 'Pengaturan', peran: ['ADMIN'], keterangan: 'Kop hasil, label', ikon: Settings, kelompok: 'admin' },
  { nama: 'audit', label: 'Audit log', peran: ['ADMIN'], keterangan: 'Jejak aktivitas', ikon: History, kelompok: 'admin' },
]

export interface GrupMenu { kelompok: Kelompok; judul: string; item: ItemMenu[] }

/** Menu yang boleh dilihat satu peran, dikelompokkan; kelompok kosong tidak ditampilkan. */
export function menuUntuk(peran: Peran | undefined): GrupMenu[] {
  if (!peran) return []
  const boleh = [...MENU, ...MENU_ADMIN].filter((m) => peranBoleh(peran, m.peran))
  return (Object.keys(JUDUL_KELOMPOK) as Kelompok[])
    .map((k) => ({ kelompok: k, judul: JUDUL_KELOMPOK[k], item: boleh.filter((m) => m.kelompok === k) }))
    .filter((g) => g.item.length > 0)
}

export function halamanAwal(peran: Peran): string {
  return [...MENU, ...MENU_ADMIN].find((m) => peranBoleh(peran, m.peran))?.nama ?? 'order'
}
