/** Tipe respons /api/v1/inventory (lis/api/inventory.py). Angka desimal dikirim sebagai number atau string. */
type Angka = number | string

export interface PeringatanInventory {
  stok_menipis: number; kedaluwarsa_30_hari: number; pemakaian_tertunda: number; suhu_belum_diisi: number
}

export interface Lokasi { id: number; kode: string; nama: string; jenis: string; suhu_min: Angka | null; suhu_max: Angka | null
  wajib_log_suhu: boolean; lokasi_kerja: boolean; aktif: boolean }
export interface Barang { id: number; kode: string; nama: string; kategori_id: number; merk: string | null; alat_id: number | null
  supplier_utama_id: number | null; is_kso: boolean; satuan_beli: string; satuan_pakai: string; isi_per_satuan_beli: Angka
  stabilitas_buka_hari: number | null; suhu_simpan: string; perlu_lot: boolean; stok_minimum: Angka; lead_time_hari: number
  harga_terakhir: Angka | null; barcode: string | null; aktif: boolean }
export interface Supplier { id: number; nama: string; jenis: string; kontak: string | null; no_hp: string | null; aktif: boolean }
export interface Kategori { id: number; kode: string; nama: string; wajib_coa: boolean }

export interface Batch { id: number; kode: string; barang_id: number; barang_kode: string; barang: string; kategori: string | null
  satuan: string; lokasi_id: number; lokasi: string; no_lot: string; tgl_expired: string | null; qty: Angka
  harga_satuan: Angka | null; status: string; tgl_terima: string | null; sisa_hari: number | null; is_kso: boolean
  vial_aktif?: { id: number; tgl_kadaluarsa_buka: string }[]; stabilitas_buka_hari?: number | null; alat_id?: number | null }
export interface RingkasBarang { barang_id: number; kode: string; nama: string; satuan: string; minimum: Angka; tersedia: Angka }

export interface Mutasi { id: number; batch_id: number; jenis: string; qty: Angka; saldo: Angka; alasan: string | null
  ref_tabel: string | null; ref_id: number | null; petugas: string; waktu: string }

export interface Vial { id: number; batch_id: number; batch_kode: string; barang: string; no_lot: string; tgl_expired: string | null
  tgl_buka: string; tgl_kadaluarsa_buka: string; sisa_hari: number; alat: string | null; dibuka_oleh: string | null
  status: string; label_dicetak: boolean; qty_awal: Angka | null; satuan: string }

export interface Tertunda { id: number; barang: string; satuan: string; qty: Angka; jenis: string; ref_tabel: string | null
  ref_id: number | null; alasan: string | null; created_at: string; catatan_selesai?: string | null }

export interface Dashboard {
  stok_menipis: { barang_id: number; kode: string; nama: string; satuan: string; tersedia: Angka; minimum: Angka }[]
  akan_kedaluwarsa: { batch_id: number; kode: string; barang: string; no_lot: string; lokasi: string; qty: Angka; satuan: string
    tgl_expired: string; sisa_hari: number; status: string }[]
  vial_hampir_habis_stabil: { buka_id: number; barang: string; no_lot: string; tgl_buka: string; tgl_kadaluarsa_buka: string; sisa_hari: number }[]
  suhu_belum_diisi: { lokasi_id: number; lokasi: string; sesi: string }[]
  pemakaian_tertunda: Tertunda[]
  karantina: number
  grafik: { bulan: string; dipakai: Angka; terbuang: Angka }[]
}

export interface ItemPermintaan { id: number; barang_id: number; barang: string; satuan_beli: string; qty_minta: Angka
  qty_disetujui: Angka | null; alasan: string | null }
export interface Permintaan { id: number; no_permintaan: string; tujuan_supplier_id: number; tujuan: string | null; status: string
  catatan: string | null; dibuat_oleh: string | null; created_at: string; diajukan_at: string | null; approved_by: string | null
  approved_at: string | null; alasan_tolak: string | null; dikirim_oleh: string | null; dikirim_at: string | null; item: ItemPermintaan[] }
export interface Saran { barang_id: number; kode: string; nama: string; supplier_id: number | null; satuan_beli: string
  satuan_pakai: string; pakai_per_hari: Angka; tersedia: Angka; stok_minimum: Angka; kebutuhan: Angka; saran_pakai: Angka; saran_beli: Angka }

export interface ItemPenerimaan { id: number; barang_id: number; barang: string; satuan_beli: string; satuan_pakai: string
  no_lot: string; tgl_expired: string | null; qty_beli: Angka; qty_pakai: Angka; harga_satuan_beli: Angka | null
  kondisi_ok: boolean; coa_ada: boolean; lokasi_id: number; lokasi: string; hasil_cek: string; alasan: string | null
  batch_id: number | null; batch_kode: string | null }
export interface Penerimaan { id: number; no_penerimaan: string; supplier_id: number; supplier: string | null
  permintaan_id: number | null; no_permintaan: string | null; no_surat_jalan: string | null; no_faktur: string | null
  tgl_terima: string; suhu_saat_terima: Angka | null; catatan: string | null; diterima_oleh: string | null; status: string
  item: ItemPenerimaan[] }

export interface Opname { id: number; periode: string; lokasi_id: number; lokasi: string; status: string; created_at: string
  dihitung_at: string | null; approved_at: string | null; approved_by?: string
  item?: { id: number; batch_id: number; batch_kode: string; barang: string; no_lot: string; tgl_expired: string | null
    satuan: string; qty_sistem: Angka; qty_fisik: Angka | null; selisih: Angka | null; alasan: string | null }[] }

export interface BeritaAcara { id: number; no_berita_acara: string; tgl: string; saksi: string; metode: string; catatan: string | null
  dibuat_oleh: string | null; created_at: string
  item: { batch_kode: string; barang: string; no_lot: string; tgl_expired: string | null; lokasi: string; qty: Angka
    satuan: string; alasan: string; nilai: Angka }[] }

export interface SelSuhu { suhu: Angka; kelembapan: Angka | null; luar: boolean; tindakan: string | null; petugas: string; jam: string }
export interface SuhuHarian { tanggal: string; sesi_wajib: string[]
  lokasi: { id: number; kode: string; nama: string; jenis: string; suhu_min: Angka | null; suhu_max: Angka | null
    sesi: Record<string, SelSuhu | null> }[] }
export interface RekapSuhu { lokasi: { id: number; kode: string; nama: string; suhu_min: Angka | null; suhu_max: Angka | null }
  bulan: string; hari: { tanggal: string; sesi: Record<string, SelSuhu> }[]; di_luar_rentang: number; terisi: number; wajib: number }

export interface Laporan { judul: string; kolom: { key: string; label: string }[]; baris: Record<string, unknown>[]; catatan: string | null }

export const NAMA_JENIS_MUTASI: Record<string, string> = {
  MASUK: 'Masuk', PAKAI_PASIEN: 'Pakai pasien', PAKAI_RERUN: 'Run ulang', PAKAI_QC: 'QC', PAKAI_KALIBRASI: 'Kalibrasi',
  PAKAI_HARIAN_ALAT: 'Harian alat', RUSAK: 'Rusak', KADALUARSA: 'Kedaluwarsa', RETUR: 'Retur', PINDAH_KELUAR: 'Pindah keluar',
  PINDAH_MASUK: 'Pindah masuk', PENYESUAIAN: 'Penyesuaian opname',
}
export const NAMA_STATUS_BATCH: Record<string, string> = {
  TERSEDIA: 'Tersedia', KARANTINA: 'Karantina', KADALUARSA: 'Kedaluwarsa', HABIS: 'Habis', DIMUSNAHKAN: 'Dimusnahkan',
}
export const NAMA_STATUS_PERMINTAAN: Record<string, string> = {
  DRAFT: 'Draf', DIAJUKAN: 'Diajukan', DISETUJUI: 'Disetujui', DITOLAK: 'Ditolak', DIKIRIM: 'Dikirim', DITERIMA: 'Diterima',
}
export const NAMA_SESI: Record<string, string> = { PAGI: 'Pagi', SIANG: 'Siang', SORE: 'Sore', MALAM: 'Malam' }
