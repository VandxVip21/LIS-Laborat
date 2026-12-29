import { LEBAR } from '@/lib/tabel'

export interface Opsi { label: string; value: string | number }

export interface Field {
  key: string
  label: string
  jenis: 'teks' | 'angka' | 'desimal' | 'pilih' | 'saklar' | 'panjang'
  wajib?: boolean
  opsi?: Opsi[]
  opsiDari?: { url: string; label: (x: Record<string, unknown>) => string; nilai?: (x: Record<string, unknown>) => string | number }
  tampilJika?: (data: Record<string, unknown>) => boolean
  bantuan?: string
}

/** Kolom tabel master. `lebar` (px) untuk kolom berisi pendek; kolom tanpa lebar (mis. Nama) mengambil sisa ruang. */
export interface Kolom { key: string; label: string; lebar?: number; format?: (v: unknown, baris: Record<string, unknown>) => string }

export interface Entitas {
  nama: string
  label: string
  url: string
  kolom: Kolom[]
  field: Field[]
  bawaan: Record<string, unknown>
  detail?: 'pemeriksaan' | 'alat'
}

const ya = (v: unknown) => (v ? 'Ya' : 'Tidak')
const pilihan = (...v: string[]): Opsi[] => v.map((x) => ({ label: x, value: x }))

export const ENTITAS: Entitas[] = [
  {
    nama: 'pemeriksaan', label: 'Pemeriksaan', url: '/master/pemeriksaan', detail: 'pemeriksaan',
    kolom: [
      { key: 'kode', label: 'Kode', lebar: 90 }, { key: 'nama', label: 'Nama' },
      { key: 'kategori_nama', label: 'Kategori', lebar: 150 }, { key: 'tipe_hasil', label: 'Tipe hasil', lebar: 100 },
      { key: 'satuan', label: 'Satuan', lebar: 90 }, { key: 'loinc_code', label: 'LOINC', lebar: 100 },
      { key: 'is_panel', label: 'Panel', format: ya, lebar: LEBAR.yaTidak }, { key: 'aktif', label: 'Aktif', format: ya, lebar: LEBAR.yaTidak },
    ],
    field: [
      { key: 'kode', label: 'Kode', jenis: 'teks', wajib: true, bantuan: 'Huruf besar/angka, dipakai di rumus, mis. HGB' },
      { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true },
      { key: 'kategori_id', label: 'Kategori', jenis: 'pilih', wajib: true, opsiDari: { url: '/master/kategori', label: (x) => String(x.nama) } },
      { key: 'spesimen_tipe_id', label: 'Tipe spesimen', jenis: 'pilih', opsiDari: { url: '/master/spesimen-tipe', label: (x) => `${x.kode} (${x.nama})` } },
      { key: 'is_panel', label: 'Panel (paket beberapa parameter)', jenis: 'saklar' },
      { key: 'is_orderable', label: 'Bisa dipesan langsung', jenis: 'saklar' },
      { key: 'tipe_hasil', label: 'Tipe hasil', jenis: 'pilih', opsi: pilihan('NUMERIK', 'TEKS', 'PILIHAN', 'HITUNG') },
      { key: 'rumus', label: 'Rumus', jenis: 'teks', tampilJika: (d) => d.tipe_hasil === 'HITUNG', bantuan: 'Kode pemeriksaan dengan + - * / ( ), mis. CHOL - HDL - TG/5' },
      { key: 'pilihan_hasil', label: 'Pilihan hasil', jenis: 'teks', tampilJika: (d) => d.tipe_hasil === 'PILIHAN', bantuan: 'Dipisah tanda |, mis. Negatif|Positif' },
      { key: 'satuan', label: 'Satuan', jenis: 'teks' },
      { key: 'desimal', label: 'Jumlah desimal', jenis: 'angka' },
      { key: 'metode', label: 'Metode', jenis: 'teks' },
      { key: 'loinc_code', label: 'Kode LOINC', jenis: 'teks', bantuan: 'Wajib untuk kirim hasil ke SATUSEHAT' },
      { key: 'tat_menit', label: 'Target TAT (menit)', jenis: 'angka' },
      { key: 'batas_mustahil_min', label: 'Batas mustahil bawah', jenis: 'desimal', tampilJika: (d) => d.tipe_hasil === 'NUMERIK', bantuan: 'Nilai di bawah ini hampir pasti salah ketik; analis wajib konfirmasi' },
      { key: 'batas_mustahil_max', label: 'Batas mustahil atas', jenis: 'desimal', tampilJika: (d) => d.tipe_hasil === 'NUMERIK' },
      { key: 'delta_persen', label: 'Delta check (%)', jenis: 'desimal', tampilJika: (d) => d.tipe_hasil === 'NUMERIK', bantuan: 'Tandai bila berubah lebih dari persentase ini dibanding hasil sebelumnya. Kosongkan untuk mematikan.' },
      { key: 'delta_hari', label: 'Delta check: hasil sebelumnya dalam (hari)', jenis: 'angka', tampilJika: (d) => d.tipe_hasil === 'NUMERIK' },
      { key: 'tarif', label: 'Tarif (Rp)', jenis: 'desimal' },
      { key: 'urutan_cetak', label: 'Urutan cetak', jenis: 'angka' },
      { key: 'aktif', label: 'Aktif', jenis: 'saklar' },
    ],
    bawaan: { tipe_hasil: 'NUMERIK', is_panel: false, is_orderable: true, desimal: 1, tarif: '0', urutan_cetak: 0, aktif: true, delta_hari: 7 },
  },
  {
    nama: 'dokter', label: 'Dokter pengirim', url: '/master/dokter',
    kolom: [{ key: 'kode', label: 'Kode', lebar: LEBAR.kode }, { key: 'nama', label: 'Nama' }, { key: 'spesialis', label: 'Spesialis', lebar: 200 },
      { key: 'aktif', label: 'Aktif', format: ya, lebar: LEBAR.yaTidak }],
    field: [
      { key: 'kode', label: 'Kode', jenis: 'teks', wajib: true }, { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true },
      { key: 'spesialis', label: 'Spesialis', jenis: 'teks' }, { key: 'ihs_practitioner', label: 'ID Practitioner SATUSEHAT', jenis: 'teks' },
      { key: 'aktif', label: 'Aktif', jenis: 'saklar' },
    ],
    bawaan: { aktif: true },
  },
  {
    nama: 'unit', label: 'Unit / ruangan', url: '/master/unit',
    kolom: [{ key: 'kode', label: 'Kode', lebar: LEBAR.kode }, { key: 'nama', label: 'Nama' }, { key: 'tipe', label: 'Tipe', lebar: 100 }],
    field: [
      { key: 'kode', label: 'Kode', jenis: 'teks', wajib: true }, { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true },
      { key: 'tipe', label: 'Tipe', jenis: 'pilih', wajib: true, opsi: pilihan('RAJAL', 'RANAP', 'IGD', 'MCU', 'LUAR') },
    ],
    bawaan: { tipe: 'RAJAL' },
  },
  {
    nama: 'penjamin', label: 'Penjamin', url: '/master/penjamin',
    kolom: [{ key: 'kode', label: 'Kode', lebar: LEBAR.kode }, { key: 'nama', label: 'Nama' }],
    field: [{ key: 'kode', label: 'Kode', jenis: 'teks', wajib: true }, { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true }],
    bawaan: {},
  },
  {
    nama: 'kategori', label: 'Kategori', url: '/master/kategori',
    kolom: [{ key: 'nama', label: 'Nama' }, { key: 'urutan', label: 'Urutan', lebar: LEBAR.angka }],
    field: [{ key: 'nama', label: 'Nama', jenis: 'teks', wajib: true }, { key: 'urutan', label: 'Urutan', jenis: 'angka' }],
    bawaan: { urutan: 0 },
  },
  {
    nama: 'spesimen-tipe', label: 'Tipe spesimen', url: '/master/spesimen-tipe',
    kolom: [{ key: 'kode', label: 'Kode', lebar: LEBAR.kode }, { key: 'nama', label: 'Nama' }, { key: 'warna_tabung', label: 'Tabung', lebar: 140 },
      { key: 'snomed_code', label: 'SNOMED CT', lebar: 130 }],
    field: [
      { key: 'kode', label: 'Kode', jenis: 'teks', wajib: true }, { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true },
      { key: 'warna_tabung', label: 'Warna tabung', jenis: 'teks' }, { key: 'volume_ml', label: 'Volume (mL)', jenis: 'desimal' },
      { key: 'stabilitas_jam', label: 'Stabilitas (jam)', jenis: 'angka' },
      { key: 'snomed_code', label: 'Kode SNOMED CT', jenis: 'teks', bantuan: 'Wajib untuk kirim Specimen ke SATUSEHAT' },
    ],
    bawaan: {},
  },
  {
    nama: 'alat', label: 'Alat', url: '/master/alat', detail: 'alat',
    kolom: [{ key: 'nama', label: 'Nama' }, { key: 'profil', label: 'Profil', lebar: 140 }, { key: 'protokol', label: 'Protokol', lebar: 90 },
      { key: 'koneksi', label: 'Koneksi', lebar: 120 }, { key: 'port', label: 'Port', lebar: 160 },
      { key: 'ip_diizinkan', label: 'IP diizinkan', lebar: 150, format: (v, b) => (b.koneksi !== 'TCP_SERVER' ? '-' : (v as string) || 'Semua (belum dibatasi)') },
      { key: 'aktif', label: 'Aktif', format: ya, lebar: LEBAR.yaTidak }],
    field: [
      { key: 'nama', label: 'Nama', jenis: 'teks', wajib: true }, { key: 'merk', label: 'Merk', jenis: 'teks' },
      {
        key: 'profil', label: 'Profil alat', jenis: 'pilih',
        opsiDari: { url: '/alat/profil', label: (x) => `${x.nama} (${x.protokol})`, nilai: (x) => x.kode as string },
        bantuan: 'Format pesan dan mapping kode lazim untuk merk/model ini. Kosongkan untuk alat lain.',
      },
      { key: 'protokol', label: 'Protokol', jenis: 'pilih', wajib: true, opsi: pilihan('ASTM', 'HL7') },
      {
        key: 'koneksi', label: 'Koneksi', jenis: 'pilih', wajib: true,
        opsi: [
          { label: 'TCP, alat menyambung ke LIS (TCP_SERVER)', value: 'TCP_SERVER' },
          { label: 'TCP, LIS menyambung ke alat (TCP_CLIENT)', value: 'TCP_CLIENT' },
          { label: 'Kabel serial RS-232 / USB (SERIAL)', value: 'SERIAL' },
          { label: 'Folder file hasil (FOLDER)', value: 'FOLDER' },
        ],
      },
      { key: 'host', label: 'Host / folder', jenis: 'teks', bantuan: 'IP alat (TCP_CLIENT) atau path folder (FOLDER)' },
      { key: 'port', label: 'Port', jenis: 'teks', bantuan: 'Nomor port TCP, mis. 5100; serial: /dev/ttyUSB0@9600 atau COM3@9600' },
      {
        key: 'ip_diizinkan', label: 'IP alat yang diizinkan', jenis: 'teks', tampilJika: (d) => d.koneksi === 'TCP_SERVER',
        bantuan: 'Hanya alamat ini yang boleh mengirim hasil ke port alat, dipisah koma, mis. 192.168.1.21 atau 192.168.1.0/24. '
          + 'Kosong = semua komputer di jaringan boleh menyambung.',
      },
      { key: 'bidirectional', label: 'Dua arah (host query)', jenis: 'saklar' }, { key: 'aktif', label: 'Aktif', jenis: 'saklar' },
    ],
    bawaan: { protokol: 'ASTM', koneksi: 'TCP_SERVER', bidirectional: false, aktif: true },
  },
]
