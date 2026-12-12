export type Peran = 'ADMIN' | 'SAMPLING' | 'ANALIS' | 'DOKTER_PK' | 'KASIR'

export interface Pengguna {
  id: number
  username: string
  nama: string
  peran: Peran
  wajib_ganti_password: boolean
  alasan_ganti_password: 'AWAL' | 'KEDALUWARSA' | null
  mfa_aktif: boolean
  wajib_mfa: boolean
}

export interface Pasien {
  id: number
  no_rm: string
  nik: string | null
  ihs_number: string | null
  nama: string
  jk: 'L' | 'P'
  tgl_lahir: string
  alamat: string | null
  no_hp: string | null
  umur: string
}

export interface Ref { id: number; nama: string }

export interface ItemOrder { id: number; test_id: number; test_kode: string; test_nama: string; harga: string; status: string }

export interface SpesimenBaca {
  id: number
  barcode: string
  tipe_kode: string
  tipe_nama: string
  warna_tabung: string | null
  status: string
  waktu_ambil: string | null
  waktu_terima: string | null
  alasan_tolak: string | null
}

export interface OrderDetail {
  id: number
  no_lab: string
  no_order: string
  no_rawat: string | null
  status: string
  prioritas: 'RUTIN' | 'CITO'
  sumber: string
  tgl_order: string
  tgl_selesai: string | null
  pasien: Pasien
  dokter: Ref | null
  unit: Ref | null
  penjamin: Ref | null
  diagnosa_klinis: string | null
  catatan: string | null
  alasan_batal: string | null
  total_harga: string
  items: ItemOrder[]
  spesimen: SpesimenBaca[]
}

export interface OrderRingkas {
  id: number
  no_lab: string
  status: string
  prioritas: string
  tgl_order: string
  pasien_nama: string
  no_rm: string
  unit_nama: string | null
  pemeriksaan: string
}

export interface Anggota { test_id: number; kode: string; nama: string; urutan: number }

export interface Pemeriksaan {
  id: number
  kode: string
  nama: string
  kategori_id: number
  kategori_nama: string
  spesimen_tipe_id: number | null
  spesimen_kode: string | null
  is_panel: boolean
  is_orderable: boolean
  tipe_hasil: 'NUMERIK' | 'TEKS' | 'PILIHAN' | 'HITUNG'
  rumus: string | null
  pilihan_hasil: string | null
  satuan: string | null
  desimal: number
  metode: string | null
  loinc_code: string | null
  tat_menit: number | null
  tarif: string
  urutan_cetak: number
  aktif: boolean
  anggota: Anggota[]
}

export interface SpesimenInfo extends SpesimenBaca {
  order_id: number
  no_lab: string
  order_status: string
  prioritas: string
  pasien_nama: string
  no_rm: string
  jk: string
  tgl_lahir: string
}

export interface HasilScan { spesimen: SpesimenInfo; pengganti: SpesimenInfo | null }

export interface OrderSampling {
  id: number
  no_lab: string
  status: string
  prioritas: string
  tgl_order: string
  pasien_nama: string
  no_rm: string
  unit_nama: string | null
  spesimen: SpesimenBaca[]
}

export interface HasilBaris {
  id: number
  test_id: number
  kode: string
  nama: string
  kategori: string
  tipe_hasil: string
  pilihan: string[]
  nilai: string | null
  flag: string | null
  satuan: string | null
  rujukan_teks: string | null
  metode: string | null
  status: 'KOSONG' | 'DRAFT' | 'VERIFIKASI' | 'VALIDASI'
  sumber: string
  catatan: string | null
  input_by_nama: string | null
  verified_by_nama: string | null
  validated_by_nama: string | null
  sebelumnya: { nilai: string | null; flag: string | null; waktu: string | null } | null
  delta: boolean
  kritis_dilaporkan: boolean
  revisi: number
}

export interface OrderKerja {
  id: number
  no_lab: string
  status: string
  prioritas: string
  tgl_order: string
  pasien_nama: string
  no_rm: string
  jumlah: { KOSONG: number; DRAFT: number; VERIFIKASI: number; VALIDASI: number }
  ada_kritis: boolean
  kritis_belum_lapor: boolean
  kritis_menit: number | null
  kritis_terlambat: boolean
}

export interface Peringatan { kritis_belum_lapor: number; kritis_terlambat: number; batas_menit: number; revisi_belum_disampaikan: number }
