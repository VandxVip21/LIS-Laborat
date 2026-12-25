import { get } from './client'
import { instrumentApi } from './instruments'

/**
 * Data halaman Dashboard (flag VITE_FITUR_DASHBOARD_BARU).
 *
 * Semua angka dari `GET /laporan/dashboard` dipakai apa adanya. Rincian diambil dari endpoint yang SUDAH ADA:
 * `GET /alat/status` (keterangan alat, lewat `statusDari`) dan `GET /qc/material` (QC mana yang belum/ditolak).
 *
 * Kolom USULAN FRONTEND (lihat docs/api-requests.md, "2026-12-24 · Dashboard") boleh belum ada:
 * `kritis.belum_lapor_daftar`, `kritis.hari_ini`, `pasien_belum_selesai_kemarin`. Adapter ini memberi `null` bila
 * kolom itu tidak ada atau bentuknya tidak dikenal, dan langsung memakainya begitu backend mengirimnya.
 */

export interface Antrean { sampling: number; penerimaan: number; isi: number; verifikasi: number; validasi: number }

/**
 * Satu nilai kritis yang belum dilaporkan (USULAN FRONTEND). No. RM ditampilkan; nama pasien dan NIK tidak pernah
 * diterima (dibuang adapter bila ikut terkirim).
 */
export interface KritisBelumLapor {
  hasil_id: number
  order_id: number
  kode: string
  /** Nama pemeriksaan, bukan nama pasien. */
  nama: string
  nilai: string
  satuan: string | null
  no_rm: string | null
  ruang: string | null
  /** Waktu hasil diisi (ISO). */
  input_at: string | null
  /** Menit sejak hasil diisi. */
  menit: number
  terlambat: boolean
}

export interface AlatRingkas { id: number; nama: string; status_koneksi: string | null; hidup: boolean; perlu_tindakan: number }

export interface LaporanDashboard {
  tanggal: string
  order: { total: number; cito: number; batal: number }
  antrean: Antrean
  kritis: {
    /** Semua tanggal (backend memakai peringatan()). */
    belum_lapor: number
    terlambat: number
    /** Dari pengaturan `batas_lapor_kritis_menit`. */
    batas_menit: number
    /** null = backend belum menyediakan rincian. */
    belum_lapor_daftar: KritisBelumLapor[] | null
    /** null = backend belum menyediakan angka hari ini. */
    hari_ini: { jumlah: number; dilaporkan: number } | null
  }
  revisi_belum_disampaikan: number
  /** TAT hasil yang divalidasi hari ini: dari diterima lab sampai divalidasi. */
  tat: { jumlah: number; median_menit: number | null }
  qc: { material: number; diterima: number; peringatan: number; ditolak: number; belum: number }
  /** Hanya alat aktif. */
  alat: AlatRingkas[]
  layanan_alat_mati: boolean
  /** Tabung ditolak kemarin dan hari ini. */
  tolak: number
  /** null = backend belum menyediakan (USULAN FRONTEND). */
  pasien_belum_selesai_kemarin: number | null
}

/** Baris `GET /qc/material` (skema MaterialBaca). */
export interface MaterialQc {
  id: number
  alat_id: number
  test_id: number
  nama_kontrol: string
  no_lot: string
  level: 'L1' | 'L2' | 'L3'
  target_mean: string
  target_sd: string
  tgl_expired: string | null
  aktif: boolean
  test_kode: string
  test_nama: string
  alat_nama: string
  status_hari_ini: 'DITERIMA' | 'PERINGATAN' | 'DITOLAK' | null
}

type Mentah = Record<string, unknown>
const angka = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const teks = (x: unknown): string | null => (typeof x === 'string' ? x : null)

/** Hanya kolom yang dikenal yang disalin: nama pasien dan NIK yang ikut terkirim tidak pernah sampai ke layar. */
function kasusKritis(x: unknown): KritisBelumLapor | null {
  if (!x || typeof x !== 'object') return null
  const k = x as Mentah
  if (!angka(k.menit) || !angka(k.hasil_id) || !angka(k.order_id)) return null
  return {
    hasil_id: k.hasil_id,
    order_id: k.order_id,
    kode: teks(k.kode) ?? '',
    nama: teks(k.nama) ?? teks(k.kode) ?? 'Pemeriksaan',
    nilai: teks(k.nilai) ?? '',
    satuan: teks(k.satuan),
    no_rm: teks(k.no_rm),
    ruang: teks(k.ruang),
    input_at: teks(k.input_at),
    menit: k.menit,
    terlambat: k.terlambat === true,
  }
}

function hariIni(x: unknown): LaporanDashboard['kritis']['hari_ini'] {
  if (!x || typeof x !== 'object') return null
  const h = x as Mentah
  return angka(h.jumlah) && angka(h.dilaporkan) ? { jumlah: h.jumlah, dilaporkan: h.dilaporkan } : null
}

export function normalisasiLaporan(raw: unknown): LaporanDashboard {
  const r = raw as Mentah & Omit<LaporanDashboard, 'kritis' | 'pasien_belum_selesai_kemarin'>
  const k = (r.kritis ?? {}) as Mentah
  const daftar = Array.isArray(k.belum_lapor_daftar)
    ? k.belum_lapor_daftar.map(kasusKritis).filter((x): x is KritisBelumLapor => x !== null)
    : null
  return {
    tanggal: r.tanggal,
    order: r.order,
    antrean: r.antrean,
    kritis: {
      belum_lapor: angka(k.belum_lapor) ? k.belum_lapor : 0,
      terlambat: angka(k.terlambat) ? k.terlambat : 0,
      batas_menit: angka(k.batas_menit) ? k.batas_menit : 0,
      belum_lapor_daftar: daftar,
      hari_ini: hariIni(k.hari_ini),
    },
    revisi_belum_disampaikan: r.revisi_belum_disampaikan,
    tat: r.tat,
    qc: r.qc,
    alat: r.alat ?? [],
    layanan_alat_mati: r.layanan_alat_mati,
    tolak: r.tolak,
    pasien_belum_selesai_kemarin: angka(r.pasien_belum_selesai_kemarin) ? r.pasien_belum_selesai_kemarin : null,
  }
}

export const dashboardApi = {
  laporan: async (latar = true) => normalisasiLaporan(await get<unknown>('/laporan/dashboard', { latar })),
  qcMaterial: (latar = true) => get<MaterialQc[]>('/qc/material', { latar }),
  /** Sama dengan sumber halaman Alat lab, supaya status alat dibaca dengan satu aturan (`statusDari`). */
  alatStatus: (latar = true) => instrumentApi.status(latar),
}
