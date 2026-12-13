import type { Component } from 'vue'
import {
  ArrowLeftRight, ClipboardList, FileSpreadsheet, FlaskConical, Gauge, PackageCheck, Settings2, ShoppingCart,
  Thermometer, Trash2, Warehouse,
} from 'lucide-vue-next'
import type { Peran } from '@/api/tipe'

/** Sama dengan pembagian hak akses di lis/api/inventory.py. KOORDINATOR mewarisi ANALIS. */
export const INV_BACA: Peran[] = ['ADMIN', 'ANALIS', 'LOGISTIK']
export const INV_ANALIS: Peran[] = ['ADMIN', 'ANALIS']
export const INV_KEPALA: Peran[] = ['ADMIN', 'KOORDINATOR']
export const INV_GUDANG: Peran[] = ['ADMIN', 'KOORDINATOR', 'LOGISTIK']
export const INV_PINDAH: Peran[] = ['ADMIN', 'ANALIS', 'LOGISTIK']

export interface Halaman { nama: string; label: string; peran: Peran[]; ikon: Component }

/** Urutan mengikuti kerja harian: lihat kondisi, pakai, pantau suhu, lalu pengadaan dan administrasi bulanan. */
export const HALAMAN: Halaman[] = [
  { nama: 'ringkasan', label: 'Ringkasan', peran: INV_BACA, ikon: Gauge },
  { nama: 'stok', label: 'Stok', peran: INV_BACA, ikon: Warehouse },
  { nama: 'buka-vial', label: 'Buka vial', peran: INV_ANALIS, ikon: FlaskConical },
  { nama: 'pemakaian', label: 'Pemakaian', peran: INV_PINDAH, ikon: ArrowLeftRight },
  { nama: 'suhu', label: 'Log suhu', peran: INV_ANALIS, ikon: Thermometer },
  { nama: 'permintaan', label: 'Permintaan', peran: INV_GUDANG, ikon: ShoppingCart },
  { nama: 'penerimaan', label: 'Penerimaan', peran: INV_GUDANG, ikon: PackageCheck },
  { nama: 'opname', label: 'Opname', peran: INV_ANALIS, ikon: ClipboardList },
  { nama: 'pemusnahan', label: 'Pemusnahan', peran: INV_KEPALA, ikon: Trash2 },
  { nama: 'laporan', label: 'Laporan', peran: INV_GUDANG, ikon: FileSpreadsheet },
  { nama: 'master', label: 'Pengaturan', peran: INV_KEPALA, ikon: Settings2 },
]
