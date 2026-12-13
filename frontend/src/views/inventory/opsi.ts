import { ref } from 'vue'
import { get } from '@/api/client'
import type { Barang, Kategori, Lokasi, Supplier } from '@/api/inventory'

interface AlatRingkas { id: number; nama: string }

/** Data acuan untuk pilihan di form inventory, dimuat sekali per halaman. */
export function useAcuan() {
  const lokasi = ref<Lokasi[]>([])
  const barang = ref<Barang[]>([])
  const supplier = ref<Supplier[]>([])
  const kategori = ref<Kategori[]>([])
  const alat = ref<AlatRingkas[]>([])

  async function muat(...jenis: ('lokasi' | 'barang' | 'supplier' | 'kategori' | 'alat')[]) {
    await Promise.all(jenis.map(async (j) => {
      if (j === 'lokasi') lokasi.value = await get<Lokasi[]>('/inventory/master/lokasi')
      if (j === 'barang') barang.value = await get<Barang[]>('/inventory/master/barang')
      if (j === 'supplier') supplier.value = await get<Supplier[]>('/inventory/master/supplier')
      if (j === 'kategori') kategori.value = await get<Kategori[]>('/inventory/master/kategori')
      if (j === 'alat') alat.value = await get<AlatRingkas[]>('/master/alat')
    }))
  }

  const opsiLokasi = () => lokasi.value.filter((l) => l.aktif).map((l) => ({ label: l.nama, value: l.id }))
  const opsiBarang = () => barang.value.filter((b) => b.aktif).map((b) => ({ label: `${b.nama} (${b.kode})`, value: b.id }))
  const opsiSupplier = () => supplier.value.filter((s) => s.aktif).map((s) => ({ label: s.nama, value: s.id }))
  const opsiAlat = () => alat.value.map((a) => ({ label: a.nama, value: a.id }))

  return { lokasi, barang, supplier, kategori, alat, muat, opsiLokasi, opsiBarang, opsiSupplier, opsiAlat }
}

export const hariIni = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
export const bulanIni = () => hariIni().slice(0, 7)

/** Nada status ED: merah bila sudah lewat atau <= 30 hari, kuning <= 90 hari. */
export function nadaEd(sisa: number | null | undefined): 'kritis' | 'waspada' | 'netral' {
  if (sisa === null || sisa === undefined) return 'netral'
  return sisa <= 30 ? 'kritis' : sisa <= 90 ? 'waspada' : 'netral'
}
