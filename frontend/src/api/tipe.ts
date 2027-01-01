export type Peran = 'ADMIN' | 'SAMPLING' | 'ANALIS' | 'DOKTER_PK' | 'KASIR' | 'KOORDINATOR' | 'LOGISTIK'

export interface Pengguna {
  id: number
  username: string
  nama: string
  peran: Peran
  wajib_ganti_password: boolean
  alasan_ganti_password: 'AWAL' | 'KEDALUWARSA' | null
  /** Nomor WhatsApp akun sendiri, lengkap (62xxxxxxxxxx). Backend lama tidak mengirimnya. */
  no_wa?: string | null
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
  lunas_at: string | null
  lunas_oleh: string | null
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
  lunas: boolean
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
  lewat_stabilitas?: boolean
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

export interface Peringatan {
  kritis_belum_lapor: number; kritis_terlambat: number; batas_menit: number; revisi_belum_disampaikan: number
  pesan_alat_perlu_tindakan: number; layanan_alat_mati: boolean
}

export interface ProfilAlat {
  kode: string; nama: string; merk: string; bidang: string; protokol: string; koneksi: string; port: string
  dua_arah: boolean; catatan: string; jumlah_kode: number
}
export interface StatusAlat {
  id: number; nama: string; merk: string | null; profil: string | null; profil_nama: string | null; protokol: string
  koneksi: string; host: string | null; port: string | null; bidirectional: boolean; aktif: boolean
  ip_diizinkan?: string | null
  status_koneksi: string | null; status_ket: string | null; status_waktu: string | null; layanan_hidup: boolean
  pesan_terakhir: string | null; perlu_tindakan: number; jumlah_mapping: number
}
export interface PesanAlat {
  id: number; alat_id: number; alat_nama: string; arah: 'IN' | 'OUT'; barcode: string | null; status_parse: string
  error_msg: string | null; perlu_tindakan: boolean; waktu: string; ditangani_at: string | null
  ditangani_oleh_nama: string | null; catatan_tindakan: string | null
}
export interface RincianSpesimen {
  barcode: string | null; kandidat: string[]; order_id: number | null; no_lab: string | null; status: string
  tersimpan: { kode: string; test: string; nilai: string; flag: string | null; berubah: boolean }[]
  dilewati: { kode: string; alasan: string; tindakan: boolean }[]
  diabaikan: number; tindakan: boolean; galat?: string
}
export interface PesanAlatDetail extends PesanAlat { payload: string; rincian: RincianSpesimen[] | null }
