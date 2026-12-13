import type { Peran } from '@/api/tipe'

export interface ItemMenu { nama: string; label: string; peran: Peran[]; keterangan: string }

const SEMUA: Peran[] = ['ADMIN', 'SAMPLING', 'ANALIS', 'DOKTER_PK', 'KASIR']

/** Urutan mengikuti alur kerja lab, dari pasien datang sampai hasil keluar. */
export const MENU: ItemMenu[] = [
  { nama: 'registrasi', label: 'Registrasi', peran: ['ADMIN', 'SAMPLING', 'ANALIS', 'KASIR'], keterangan: 'Pasien dan order baru' },
  { nama: 'sampling', label: 'Sampling', peran: ['ADMIN', 'SAMPLING', 'ANALIS'], keterangan: 'Ambil sampel, cetak label' },
  { nama: 'penerimaan', label: 'Penerimaan', peran: ['ADMIN', 'ANALIS'], keterangan: 'Scan tabung masuk lab' },
  { nama: 'penyimpanan', label: 'Penyimpanan', peran: ['ADMIN', 'ANALIS'], keterangan: 'Simpan dan musnahkan sampel' },
  { nama: 'qc', label: 'QC harian', peran: ['ADMIN', 'ANALIS', 'DOKTER_PK'], keterangan: 'Kontrol mutu sebelum rilis' },
  { nama: 'alat', label: 'Alat lab', peran: ['ADMIN', 'ANALIS', 'DOKTER_PK'], keterangan: 'Koneksi analyzer, hasil masuk' },
  { nama: 'hasil', label: 'Hasil', peran: ['ADMIN', 'ANALIS', 'DOKTER_PK'], keterangan: 'Isi, verifikasi, validasi' },
  { nama: 'order', label: 'Daftar order', peran: SEMUA, keterangan: 'Cari order, cetak hasil' },
]

export const MENU_ADMIN: ItemMenu[] = [
  { nama: 'master', label: 'Master data', peran: ['ADMIN'], keterangan: 'Pemeriksaan, dokter, alat' },
  { nama: 'users', label: 'Pengguna', peran: ['ADMIN'], keterangan: 'Akun dan peran' },
  { nama: 'pengaturan', label: 'Pengaturan', peran: ['ADMIN'], keterangan: 'Kop hasil, label' },
  { nama: 'audit', label: 'Audit log', peran: ['ADMIN'], keterangan: 'Jejak aktivitas' },
]

export function halamanAwal(peran: Peran): string {
  return [...MENU, ...MENU_ADMIN].find((m) => m.peran.includes(peran))?.nama ?? 'order'
}
