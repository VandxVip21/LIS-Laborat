import type { RouteLocationRaw } from 'vue-router'
import type { Antrean, KritisBelumLapor, LaporanDashboard, MaterialQc } from '@/api/dashboard'
import { statusDari, type InstrumentStatus, type StatusAlatBaru } from '@/api/instruments'
import type { Peran } from '@/api/tipe'
import { jam, tanggal, tanggalJam } from '@/lib/format'
import { peranBoleh } from '@/lib/peran'
import type { IsiBanner } from './sinyal'

/**
 * Logika murni halaman Dashboard (tanpa Vue): tanggal, alur sampel, dan daftar "Perlu tindakan sekarang".
 * Semua waktu dibaca dalam WIB, sama dengan lib/format.
 */
const ZONA = 'Asia/Jakarta'

// ------------------------------------------------------------------ tanggal
/** "Kamis, 24 Desember 2026" (WIB). */
export function tanggalPanjang(d: Date | string): string {
  return new Intl.DateTimeFormat('id-ID', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .format(typeof d === 'string' ? new Date(d) : d)
}

// ------------------------------------------------------------------ alur sampel
export type KunciAlur = keyof Antrean

/** Peran mengikuti meta.peran rute tujuan di router/index.ts. */
const LAB: Peran[] = ['ADMIN', 'ANALIS', 'DOKTER_PK']
const ALUR: { kunci: KunciAlur; label: string; satuan: 'order' | 'tabung'; ke: RouteLocationRaw; peran: Peran[] }[] = [
  { kunci: 'sampling', label: 'Menunggu sampling', satuan: 'order', ke: { name: 'sampling' }, peran: ['ADMIN', 'SAMPLING', 'ANALIS'] },
  { kunci: 'penerimaan', label: 'Belum diterima lab', satuan: 'tabung', ke: { name: 'penerimaan' }, peran: ['ADMIN', 'ANALIS'] },
  { kunci: 'isi', label: 'Hasil belum diisi', satuan: 'order', ke: { name: 'hasil', query: { tahap: 'isi' } }, peran: LAB },
  { kunci: 'verifikasi', label: 'Menunggu verifikasi', satuan: 'order', ke: { name: 'hasil', query: { tahap: 'verifikasi' } }, peran: LAB },
  { kunci: 'validasi', label: 'Menunggu validasi dokter', satuan: 'order', ke: { name: 'hasil', query: { tahap: 'validasi' } }, peran: LAB },
]

export interface TahapAlur {
  kunci: KunciAlur
  label: string
  satuan: 'order' | 'tabung'
  jumlah: number
  /** Antrean terbanyak (> 0). Paling banyak satu tahap. */
  terbanyak: boolean
  /** Tidak ada antrean: tampil redup dengan "tidak ada antrean". */
  kosong: boolean
  /** null = peran ini tidak punya akses halamannya: tampil sebagai teks biasa. */
  ke: RouteLocationRaw | null
}

/**
 * Tahap dengan antrean terbanyak. Semua nol: null (tidak ada yang ditandai). Seri: tahap paling awal di alur,
 * karena antrean di hulu menahan semua tahap sesudahnya.
 */
export function tahapTerbanyak(a: Antrean): KunciAlur | null {
  let terbaik: KunciAlur | null = null
  for (const t of ALUR) if (a[t.kunci] > 0 && (terbaik === null || a[t.kunci] > a[terbaik])) terbaik = t.kunci
  return terbaik
}

export function tahapAlur(a: Antrean, peran: Peran): TahapAlur[] {
  const puncak = tahapTerbanyak(a)
  return ALUR.map((t) => ({
    kunci: t.kunci, label: t.label, satuan: t.satuan, jumlah: a[t.kunci],
    terbanyak: t.kunci === puncak, kosong: a[t.kunci] === 0,
    ke: peranBoleh(peran, t.peran) ? t.ke : null,
  }))
}

export interface BarisKecil {
  kunci: 'tolak' | 'revisi' | 'kemarin'
  label: string
  /** null = belum diketahui (kolom backend belum ada dan panel di bawah belum dimuat). */
  jumlah: number | null
  /** Halaman tujuan, jangkar di halaman ini, atau null (peran tidak punya akses: angka sebagai teks biasa). */
  tujuan: { ke: RouteLocationRaw } | { jangkar: string } | null
  /** Butir banner eskalasi yang digantikan angka ini (sinyal.ts). */
  isiBanner: IsiBanner | null
}

/** Halaman yang menampilkan tabung ditolak: Sampling (tabung pengganti perlu diambil ulang), atau Laporan (penolakan). */
const PERAN_SAMPLING: Peran[] = ['ADMIN', 'SAMPLING', 'ANALIS']
const PERAN_LAPORAN: Peran[] = ['ADMIN', 'DOKTER_PK', 'KOORDINATOR']

/**
 * Baris kecil di bawah alur sampel. `cadanganKemarin`: hitungan dari panel "Pasien belum selesai" di halaman yang
 * sama, dipakai hanya selama backend belum mengirim `pasien_belum_selesai_kemarin` (USULAN FRONTEND).
 */
export function barisKecilAlur(l: LaporanDashboard, peran: Peran, cadanganKemarin: number | null): BarisKecil[] {
  const tolakKe: RouteLocationRaw | null = peranBoleh(peran, PERAN_SAMPLING) ? { name: 'sampling' }
    : peranBoleh(peran, PERAN_LAPORAN) ? { name: 'laporan' } : null
  return [
    { kunci: 'tolak', label: 'Tabung ditolak, kemarin dan hari ini', jumlah: l.tolak, tujuan: tolakKe && { ke: tolakKe }, isiBanner: null },
    {
      kunci: 'revisi', label: 'Revisi belum disampaikan ke pengirim', jumlah: l.revisi_belum_disampaikan,
      tujuan: peranBoleh(peran, LAB) ? { ke: { name: 'hasil', query: { tahap: 'revisi' } } } : null, isiBanner: 'revisi_belum_disampaikan',
    },
    {
      kunci: 'kemarin', label: 'Pasien order kemarin yang belum selesai', jumlah: l.pasien_belum_selesai_kemarin ?? cadanganKemarin,
      tujuan: { jangkar: '#pasien-belum-selesai' }, isiBanner: null,
    },
  ]
}

// ------------------------------------------------------------------ hari ini
export interface KotakHariIni {
  kunci: 'order' | 'tat' | 'qc' | 'kritis'
  label: string
  nilai: string
  keterangan: string[]
  /** Tanda di kotak (ikon + warna); "biasa" tanpa tanda. */
  nada: 'biasa' | 'baik' | 'peringatan' | 'kritis'
}

function kotakQc(q: LaporanDashboard['qc']): KotakHariIni {
  const dasar = { kunci: 'qc', label: 'QC lulus' } as const
  if (q.material <= 0) return { ...dasar, nilai: 'Tidak ada', keterangan: ['Belum ada material QC aktif'], nada: 'biasa' }
  // Peringatan (1-2s) tetap lulus, tetapi disebut.
  const lulus = q.diterima + q.peringatan
  const bagian = [
    q.peringatan > 0 ? `${q.peringatan} peringatan` : '',
    q.belum > 0 ? `${q.belum} belum diinput` : '',
    q.ditolak > 0 ? `${q.ditolak} ditolak` : '',
  ].filter(Boolean)
  const nada = q.ditolak > 0 ? 'kritis' : q.belum > 0 || q.peringatan > 0 ? 'peringatan' : 'baik'
  return { ...dasar, nilai: `${lulus} dari ${q.material}`, keterangan: [bagian.length ? bagian.join(', ') : 'Semua lulus'], nada }
}

function kotakKritis(k: LaporanDashboard['kritis']): KotakHariIni {
  const nada = k.terlambat > 0 ? 'kritis' : k.belum_lapor > 0 ? 'peringatan' : 'biasa'
  if (!k.hari_ini) {
    return { kunci: 'kritis', label: 'Nilai kritis', nilai: String(k.belum_lapor), keterangan: ['belum dilaporkan (semua tanggal)'], nada }
  }
  const belum = Math.max(0, k.hari_ini.jumlah - k.hari_ini.dilaporkan)
  return {
    kunci: 'kritis', label: 'Nilai kritis hari ini', nilai: String(k.hari_ini.jumlah),
    keterangan: [`${k.hari_ini.dilaporkan} sudah dilaporkan${belum ? `, ${belum} belum` : ''}`], nada,
  }
}

/** Kotak "Hari ini": order masuk, TAT median, QC lulus, nilai kritis. */
export function kotakHariIni(l: LaporanDashboard): KotakHariIni[] {
  const { total, cito } = l.order
  const median = l.tat.median_menit
  return [
    {
      kunci: 'order', label: 'Order masuk', nilai: String(total),
      keterangan: [total <= 0 ? 'Belum ada order hari ini' : cito > 0 ? `${cito} CITO` : 'Tanpa CITO'], nada: 'biasa',
    },
    median === null
      ? { kunci: 'tat', label: 'TAT median', nilai: 'Belum ada hasil', keterangan: ['menunggu hasil pertama divalidasi'], nada: 'biasa' }
      : {
        kunci: 'tat', label: 'TAT median', nilai: `${median} menit`,
        keterangan: ['dari diterima lab sampai divalidasi', `${l.tat.jumlah} hasil divalidasi hari ini`], nada: 'biasa',
      },
    kotakQc(l.qc),
    kotakKritis(l.kritis),
  ]
}

// ------------------------------------------------------------------ alat lab
export interface BarisAlat {
  id: number
  nama: string
  /** Menurut aturan halaman Alat lab (`statusDari`). */
  status: InstrumentStatus
  /** Layanan interfacing mati: status alat tidak bisa dipastikan. */
  layananMati: boolean
  keterangan: string | null
  /** Pesan terakhir dari alat: jam (hari ini), tanggal dan jam, "Tidak ada", atau "Tidak diketahui" (/alat/status gagal). */
  dataTerakhir: string
  /** Pesan dari alat yang perlu ditindaklanjuti. */
  pesan: number
}

/** Baris tabel Alat lab: alat aktif dari laporan, keterangan dan pesan terakhir dari `GET /alat/status` (null = gagal). */
export function barisAlatLab(l: LaporanDashboard, status: StatusAlatBaru[] | null, kini: Date): BarisAlat[] {
  const hariIni = tanggal(kini.toISOString())
  return l.alat.map((a) => {
    const s = status?.find((x) => x.id === a.id)
    const { status: st, detail } = statusDari({
      aktif: true, layanan_hidup: a.hidup, status_koneksi: a.status_koneksi, status_ket: s?.status_ket ?? null,
    })
    const pesanTerakhir = s?.pesan_terakhir ?? null
    const dataTerakhir = status === null ? 'Tidak diketahui'
      : !pesanTerakhir ? 'Tidak ada'
        : tanggal(pesanTerakhir) === hariIni ? jam(pesanTerakhir) : tanggalJam(pesanTerakhir)
    return { id: a.id, nama: a.nama, status: st, layananMati: !a.hidup, keterangan: detail, dataTerakhir, pesan: a.perlu_tindakan }
  })
}

// ------------------------------------------------------------------ QC
export function labelLevel(level: string): string {
  const m = /^L(\d)$/.exec(level)
  return m ? `Level ${m[1]}` : level
}

export interface QcBermasalah { id: number; label: string; status: 'belum' | 'ditolak' }

/**
 * Material QC hari ini yang belum diinput atau ditolak. Hanya material aktif dan belum kedaluwarsa, sama dengan
 * hitungan backend (`_aktif`). `hariIni` = tanggal dari /laporan/dashboard (YYYY-MM-DD, WIB).
 */
export function qcBermasalah(daftar: MaterialQc[], hariIni: string): QcBermasalah[] {
  return daftar
    .filter((m) => m.aktif && (m.tgl_expired === null || m.tgl_expired >= hariIni))
    .filter((m) => m.status_hari_ini === null || m.status_hari_ini === 'DITOLAK')
    .map((m) => ({
      id: m.id,
      label: `${m.test_nama}, ${m.nama_kontrol} ${labelLevel(m.level)} (${m.alat_nama})`,
      status: m.status_hari_ini === 'DITOLAK' ? 'ditolak' : 'belum',
    }))
}

// ------------------------------------------------------------------ perlu tindakan
export type JenisTindakan = 'kritis_terlambat' | 'kritis' | 'layanan_mati' | 'alat_terputus' | 'qc'

export interface AksiTindakan {
  label: string
  ke: RouteLocationRaw
  /** Tombol utama merah ("Laporkan sekarang" untuk nilai kritis lewat batas). */
  utama: boolean
}

export interface ItemTindakan {
  jenis: JenisTindakan
  /** kritis = latar merah penuh; peringatan = tanda kuning. */
  nada: 'kritis' | 'peringatan'
  judul: string
  keterangan: string[]
  /** Rincian per kasus/alat/QC. */
  daftar: string[]
  /** Nilai kritis: false = backend belum mengirim rincian ("Detail belum tersedia"). Item lain: null. */
  detailTersedia: boolean | null
  aksi: AksiTindakan | null
}

export interface MasukanTindakan {
  laporan: LaporanDashboard
  /** `GET /alat/status`; null bila gagal dimuat (keterangan alat tidak tampil, item tetap ada). */
  alat: StatusAlatBaru[] | null
  /** `GET /qc/material`; null bila gagal dimuat (rincian QC tidak tampil, item tetap ada). */
  qc: MaterialQc[] | null
  peran: Peran
  /** Flag VITE_FITUR_KRITIS_WA. */
  kritisWa: boolean
}

/** Backend tidak mengizinkan admin melapor nilai kritis (lapor-kritis hanya analis/dokter PK). */
const PERAN_TANPA_LAPOR: Peran[] = ['ADMIN']

function barisKasus(k: KritisBelumLapor): string {
  const nilai = [k.nama, k.nilai, k.satuan].filter(Boolean).join(' ')
  return `${nilai}, RM ${k.no_rm ?? 'tidak tercatat'}, ruang ${k.ruang ?? 'tidak tercatat'}, ${k.menit} menit`
    + `${k.terlambat ? ' (lewat batas)' : ''}`
}

function itemKritis(m: MasukanTindakan): ItemTindakan | null {
  const { belum_lapor: n, terlambat, batas_menit: batas, belum_lapor_daftar } = m.laporan.kritis
  if (n <= 0) return null
  const kasus = [...(belum_lapor_daftar ?? [])].sort((a, b) => b.menit - a.menit)
  const ada = kasus.length > 0
  const terlama = ada ? kasus[0] : null

  let judul: string
  let keterangan: string
  if (n === 1) {
    judul = terlama ? `Nilai kritis ${terlama.nama} belum dilaporkan, sudah ${terlama.menit} menit` : 'Nilai kritis belum dilaporkan'
    keterangan = terlambat > 0 ? `Sudah lewat batas lapor ${batas} menit.` : `Batas lapor ${batas} menit.`
  } else {
    judul = `${n} nilai kritis belum dilaporkan${terlama ? `, yang terlama ${terlama.menit} menit` : ''}`
    keterangan = terlambat > 0 ? `${terlambat} sudah lewat batas lapor ${batas} menit.` : `Belum ada yang lewat batas lapor ${batas} menit.`
  }

  const ke: RouteLocationRaw = m.kritisWa
    ? { name: 'nilai-kritis' }
    : n === 1 && terlama
      ? { name: 'hasil-order', params: { id: String(terlama.order_id) } }
      : { name: 'hasil', query: { tahap: 'isi' } }
  const bolehLapor = !peranBoleh(m.peran, PERAN_TANPA_LAPOR)
  const label = !bolehLapor ? 'Lihat' : terlambat > 0 ? 'Laporkan sekarang' : 'Laporkan'

  return {
    jenis: terlambat > 0 ? 'kritis_terlambat' : 'kritis',
    nada: terlambat > 0 ? 'kritis' : 'peringatan',
    judul,
    keterangan: [keterangan],
    daftar: kasus.map(barisKasus),
    detailTersedia: ada,
    aksi: { label, ke, utama: bolehLapor && terlambat > 0 },
  }
}

const BUKA_ALAT: AksiTindakan = { label: 'Buka Alat lab', ke: { name: 'alat' }, utama: false }

function itemLayanan(m: MasukanTindakan): ItemTindakan | null {
  if (!m.laporan.layanan_alat_mati) return null
  const n = m.laporan.alat.length
  return {
    jenis: 'layanan_mati', nada: 'peringatan', judul: 'Layanan interfacing tidak berjalan',
    keterangan: [
      `${n > 0 ? `${n} alat terdampak. ` : ''}Sementara, hasil bisa diisi manual.`,
      'Status alat tidak bisa dipastikan sampai layanan dinyalakan.',
    ],
    daftar: [], detailTersedia: null, aksi: BUKA_ALAT,
  }
}

/** Alat aktif yang terputus menurut aturan halaman Alat lab (`statusDari`). Tidak dipakai saat layanan mati. */
function itemAlat(m: MasukanTindakan): ItemTindakan | null {
  if (m.laporan.layanan_alat_mati) return null
  const putus = m.laporan.alat
    .map((a) => {
      const ket = m.alat?.find((s) => s.id === a.id)?.status_ket ?? null
      const s = statusDari({ aktif: true, layanan_hidup: true, status_koneksi: a.status_koneksi, status_ket: ket })
      return { nama: a.nama, ...s }
    })
    .filter((a) => a.status === 'offline')
  if (!putus.length) return null
  return {
    jenis: 'alat_terputus', nada: 'peringatan',
    judul: putus.length === 1 ? `Alat ${putus[0].nama} terputus` : `${putus.length} alat terputus`,
    keterangan: [],
    // Satu alat tanpa keterangan: namanya sudah di judul, rincian tidak mengulang.
    daftar: putus.length === 1 && !putus[0].detail ? [] : putus.map((a) => (a.detail ? `${a.nama}: ${a.detail}` : a.nama)),
    detailTersedia: null, aksi: BUKA_ALAT,
  }
}

function itemQc(m: MasukanTindakan): ItemTindakan | null {
  const { belum, ditolak } = m.laporan.qc
  if (belum + ditolak <= 0) return null
  const bagian = [belum > 0 ? `${belum} belum diinput` : '', ditolak > 0 ? `${ditolak} ditolak` : ''].filter(Boolean)
  const rinci = m.qc ? qcBermasalah(m.qc, m.laporan.tanggal) : []
  return {
    jenis: 'qc', nada: 'peringatan', judul: `QC hari ini: ${bagian.join(', ')}`, keterangan: [],
    daftar: rinci.map((q) => `${q.label}: ${q.status === 'ditolak' ? 'ditolak' : 'belum diinput'}`),
    detailTersedia: null, aksi: { label: 'Isi QC', ke: { name: 'qc' }, utama: false },
  }
}

/**
 * Isi "Perlu tindakan sekarang", urut prioritas: nilai kritis lewat batas, nilai kritis belum lewat batas, layanan
 * interfacing mati, alat terputus, QC hari ini belum diinput/ditolak. Beberapa nilai kritis digabung jadi satu item.
 * Kosong = tidak ada yang perlu ditindak.
 */
export function itemPerluTindakan(m: MasukanTindakan): ItemTindakan[] {
  return [itemKritis(m), itemLayanan(m), itemAlat(m), itemQc(m)].filter((x): x is ItemTindakan => x !== null)
}
