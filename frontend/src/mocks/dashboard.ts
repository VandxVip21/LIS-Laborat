import { delay, http, HttpResponse } from 'msw'
import type { AlatRingkas, Antrean, KritisBelumLapor, MaterialQc } from '@/api/dashboard'
import type { StatusAlatBaru } from '@/api/instruments'
import type { Peringatan } from '@/api/tipe'
import { getScenario, JEDA_MS, type Scenario } from './scenarios'

/**
 * Mock halaman Dashboard (flag VITE_FITUR_DASHBOARD_BARU, menyala di `npm run dev:mock`).
 *
 * Hanya aktif pada skenario `dashboard_*`; skenario lain meneruskan `/laporan/dashboard`, `/qc/material`, dan
 * `/hasil/peringatan` ke backend asli, dan `/alat/status` ke mock koneksi alat.
 *
 * Bentuk jawaban = backend SEKARANG (tanpa kolom USULAN FRONTEND), supaya tampilan cadangan "Detail belum tersedia"
 * yang terlihat di demo. Kecuali dashboard_ramai_rinci: sama dengan dashboard_ramai ditambah kolom usulan, untuk
 * melihat tampilan setelah backend mengirim rincian. Data fiktif, tanpa nama pasien (rincian kritis hanya memuat
 * no. RM fiktif). Nama dan id alat sama dengan mock koneksi alat.
 * `/hasil/peringatan` disusun dari data yang sama, supaya banner global dan lencana menu sejalan dengan dashboard.
 */
export type SkenarioDashboard = Extract<Scenario, `dashboard_${string}`>

const MENIT = 60_000
const lalu = (m: number) => new Date(Date.now() - m * MENIT).toISOString()
const hariIniWib = (selisihHari = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() + selisihHari * 24 * 60 * MENIT))

interface AlatMock {
  id: number; nama: string; merk: string; koneksi: string; host: string | null; port: string | null; aktif: boolean
  status: string | null; ket: string | null; pesanMenit: number | null; perlu: number
}
const ALAT: AlatMock[] = [
  { id: 101, nama: 'Imunologi 01', merk: 'Contoh IM-100', koneksi: 'TCP_CLIENT', host: '192.168.10.21', port: '5000', aktif: true,
    status: 'TERHUBUNG', ket: 'Tersambung ke alat 192.168.10.21:5000', pesanMenit: 4, perlu: 0 },
  { id: 102, nama: 'Hematologi 01', merk: 'Contoh HM-50', koneksi: 'TCP_SERVER', host: null, port: '5100', aktif: true,
    status: 'MENUNGGU', ket: 'Menunggu alat di port 5100', pesanMenit: 95, perlu: 0 },
  { id: 103, nama: 'Kimia 01', merk: 'Contoh KK-200', koneksi: 'TCP_CLIENT', host: '192.168.10.41', port: '5200', aktif: true,
    status: 'TERHUBUNG', ket: 'Tersambung ke alat 192.168.10.41:5200', pesanMenit: 12, perlu: 0 },
  { id: 104, nama: 'Urinalisa 01', merk: 'Contoh UR-10', koneksi: 'SERIAL', host: null, port: '/dev/ttyUSB0@9600', aktif: true,
    status: 'TERHUBUNG', ket: 'Port serial /dev/ttyUSB0 terbuka', pesanMenit: 31, perlu: 0 },
  { id: 105, nama: 'Imunologi 02', merk: 'Contoh IM-20', koneksi: 'FOLDER', host: '/srv/lis/hasil/im20', port: null, aktif: true,
    status: 'TERHUBUNG', ket: 'Memantau folder /srv/lis/hasil/im20', pesanMenit: 38, perlu: 0 },
  { id: 106, nama: 'Hematologi 02', merk: 'Contoh HM-10', koneksi: 'TCP_SERVER', host: null, port: '5110', aktif: false,
    status: 'MATI', ket: 'Alat dinonaktifkan', pesanMenit: 40 * 24 * 60, perlu: 0 },
]
const putus = (a: AlatMock): AlatMock =>
  ({ ...a, status: 'TERPUTUS', ket: `Gagal menyambung ke ${a.host}:${a.port}: timeout; dicoba lagi`, pesanMenit: 26 * 60 })

function material(id: number, test: [string, string], kontrol: string, level: MaterialQc['level'], alat: AlatMock,
  status: MaterialQc['status_hari_ini'], ubah: Partial<MaterialQc> = {}): MaterialQc {
  return {
    id, alat_id: alat.id, test_id: id + 10, nama_kontrol: kontrol, no_lot: `LOT-26${String(id).padStart(2, '0')}`, level,
    target_mean: '100.00', target_sd: '2.50', tgl_expired: hariIniWib(60), aktif: true, test_kode: test[0], test_nama: test[1],
    alat_nama: alat.nama, status_hari_ini: status, ...ubah,
  }
}
const GLU: [string, string] = ['GLU', 'Glukosa']
const HB: [string, string] = ['HB', 'Hemoglobin']
const [, HM1, KK1] = ALAT

interface Data {
  order: { total: number; cito: number; batal: number }
  antrean: Antrean
  kritis: { belum_lapor: number; terlambat: number }
  revisi: number
  tat: { jumlah: number; median_menit: number | null }
  alat: AlatMock[]
  layananMati: boolean
  qc: MaterialQc[]
  tolak: number
  /** Kolom USULAN FRONTEND; hanya dashboard_ramai_rinci yang mengirimnya. */
  usulan?: {
    belum_lapor_daftar: KritisBelumLapor[]
    hari_ini: { jumlah: number; dilaporkan: number }
    pasien_belum_selesai_kemarin: number
  }
}

const BATAS_MENIT = 30

function data(s: SkenarioDashboard): Data {
  switch (s) {
    // Isi sama dengan dashboard_ramai; yang berbeda hanya cara handler menjawab (gagal atau tidak pernah menjawab).
    case 'dashboard_galat':
    case 'dashboard_memuat':
    case 'dashboard_ramai':
      return {
        order: { total: 48, cito: 6, batal: 1 },
        antrean: { sampling: 4, penerimaan: 7, isi: 12, verifikasi: 5, validasi: 3 },
        kritis: { belum_lapor: 1, terlambat: 1 }, revisi: 1, tat: { jumlah: 18, median_menit: 74 },
        alat: ALAT.map((a) => (a.id === 104 ? { ...a, perlu: 1 } : a)), layananMati: true, tolak: 2,
        qc: [
          material(1, GLU, 'Kontrol Kimia', 'L1', KK1, null),
          material(2, GLU, 'Kontrol Kimia', 'L2', KK1, null),
          // Tidak dihitung: nonaktif dan kedaluwarsa (sama dengan _aktif di backend).
          material(3, HB, 'Kontrol Hematologi', 'L1', HM1, null, { aktif: false }),
          material(4, HB, 'Kontrol Hematologi', 'L2', HM1, null, { tgl_expired: hariIniWib(-1) }),
        ],
      }
    case 'dashboard_ramai_rinci':
      return {
        ...data('dashboard_ramai'),
        usulan: {
          belum_lapor_daftar: [{
            hasil_id: 9001, order_id: 9001, kode: 'K', nama: 'Kalium', nilai: '6,8', satuan: 'mmol/L',
            no_rm: '00-12-34', ruang: 'ICU', input_at: lalu(42), menit: 42, terlambat: true,
          }],
          hari_ini: { jumlah: 3, dilaporkan: 2 },
          pasien_belum_selesai_kemarin: 2,
        },
      }
    case 'dashboard_aman':
      return {
        order: { total: 36, cito: 3, batal: 0 },
        antrean: { sampling: 2, penerimaan: 3, isi: 5, verifikasi: 1, validasi: 0 },
        kritis: { belum_lapor: 0, terlambat: 0 }, revisi: 0, tat: { jumlah: 22, median_menit: 58 },
        alat: ALAT, layananMati: false, tolak: 0,
        qc: [material(1, GLU, 'Kontrol Kimia', 'L1', KK1, 'DITERIMA'), material(2, HB, 'Kontrol Hematologi', 'L1', HM1, 'DITERIMA')],
      }
    case 'dashboard_banyak_kritis':
      return {
        order: { total: 52, cito: 9, batal: 2 },
        // Seri 3–3 dan 9–9: yang ditandai tahap paling awal (isi).
        antrean: { sampling: 3, penerimaan: 3, isi: 9, verifikasi: 9, validasi: 4 },
        kritis: { belum_lapor: 3, terlambat: 1 }, revisi: 2, tat: { jumlah: 30, median_menit: 81 },
        alat: ALAT, layananMati: false, tolak: 1,
        qc: [material(1, GLU, 'Kontrol Kimia', 'L1', KK1, 'DITERIMA'), material(2, GLU, 'Kontrol Kimia', 'L2', KK1, 'PERINGATAN')],
      }
    case 'dashboard_galat_sebagian':
      return {
        order: { total: 30, cito: 2, batal: 0 },
        antrean: { sampling: 1, penerimaan: 2, isi: 4, verifikasi: 2, validasi: 1 },
        kritis: { belum_lapor: 1, terlambat: 0 }, revisi: 0, tat: { jumlah: 15, median_menit: 66 },
        alat: ALAT.map((a) => (a.id === 103 ? putus(a) : a)), layananMati: false, tolak: 1,
        qc: [material(1, GLU, 'Kontrol Kimia', 'L1', KK1, 'DITERIMA'), material(2, HB, 'Kontrol Hematologi', 'L1', HM1, 'DITERIMA')],
      }
    case 'dashboard_kosong':
      return {
        order: { total: 0, cito: 0, batal: 0 },
        antrean: { sampling: 0, penerimaan: 0, isi: 0, verifikasi: 0, validasi: 0 },
        kritis: { belum_lapor: 0, terlambat: 0 }, revisi: 0, tat: { jumlah: 0, median_menit: null },
        alat: [], layananMati: false, tolak: 0, qc: [],
      }
  }
}

const qcAktif = (m: MaterialQc) => m.aktif && (m.tgl_expired === null || m.tgl_expired >= hariIniWib())

function laporan(d: Data) {
  const qc = d.qc.filter(qcAktif)
  const alat: AlatRingkas[] = d.alat.filter((a) => a.aktif).map((a) => ({
    id: a.id, nama: a.nama, status_koneksi: a.status, hidup: !d.layananMati, perlu_tindakan: a.perlu,
  }))
  return {
    tanggal: hariIniWib(),
    order: d.order,
    antrean: d.antrean,
    kritis: {
      ...d.kritis, batas_menit: BATAS_MENIT,
      ...(d.usulan ? { belum_lapor_daftar: d.usulan.belum_lapor_daftar, hari_ini: d.usulan.hari_ini } : {}),
    },
    ...(d.usulan ? { pasien_belum_selesai_kemarin: d.usulan.pasien_belum_selesai_kemarin } : {}),
    revisi_belum_disampaikan: d.revisi,
    tat: d.tat,
    qc: {
      material: qc.length,
      diterima: qc.filter((m) => m.status_hari_ini === 'DITERIMA').length,
      peringatan: qc.filter((m) => m.status_hari_ini === 'PERINGATAN').length,
      ditolak: qc.filter((m) => m.status_hari_ini === 'DITOLAK').length,
      belum: qc.filter((m) => m.status_hari_ini === null).length,
    },
    alat,
    layanan_alat_mati: d.layananMati,
    tolak: d.tolak,
  }
}

function statusAlat(d: Data): StatusAlatBaru[] {
  // Layanan mati: denyut terakhir 6 menit lalu, status di database basi.
  const waktu = d.layananMati ? lalu(6) : new Date().toISOString()
  return d.alat.map((a) => ({
    id: a.id, nama: a.nama, merk: a.merk, profil: null, profil_nama: null, protokol: 'ASTM', koneksi: a.koneksi,
    host: a.host, port: a.port, bidirectional: false, aktif: a.aktif, ip_diizinkan: null,
    status_koneksi: a.status, status_ket: a.ket, status_waktu: waktu, layanan_hidup: !d.layananMati,
    pesan_terakhir: a.pesanMenit === null ? null : lalu(a.pesanMenit), perlu_tindakan: a.perlu, jumlah_mapping: 8,
  }))
}

function peringatan(d: Data): Peringatan {
  return {
    kritis_belum_lapor: d.kritis.belum_lapor, kritis_terlambat: d.kritis.terlambat, batas_menit: BATAS_MENIT,
    revisi_belum_disampaikan: d.revisi,
    pesan_alat_perlu_tindakan: d.alat.filter((a) => a.aktif).reduce((n, a) => n + a.perlu, 0),
    layanan_alat_mati: d.layananMati,
  }
}

/**
 * Jawaban keempat endpoint untuk satu skenario, tanpa MSW (dipakai handler di bawah dan test komponen).
 * `alat` null = `/alat/status` gagal (dashboard_galat_sebagian).
 */
export function contohDashboard(s: SkenarioDashboard) {
  const d = data(s)
  return {
    laporan: laporan(d),
    qc: d.qc,
    alat: s === 'dashboard_galat_sebagian' ? null : statusAlat(d),
    peringatan: peringatan(d),
  }
}

/** Skenario dashboard yang berlaku, atau null (permintaan diteruskan). */
async function skenario(): Promise<SkenarioDashboard | null> {
  const s = getScenario()
  if (!s.startsWith('dashboard_')) return null
  if (JEDA_MS) await delay(JEDA_MS)
  return s as SkenarioDashboard
}

/** dashboard_memuat: permintaan dibiarkan menggantung, supaya kerangka memuat tiap bagian bisa dilihat dan dites. */
const gantung = (s: SkenarioDashboard) => (s === 'dashboard_memuat' ? delay('infinite') : Promise.resolve())

export const dashboardHandlers = [
  http.get('*/api/v1/laporan/dashboard', async () => {
    const s = await skenario(); if (!s) return
    await gantung(s)
    if (s === 'dashboard_galat') {
      return HttpResponse.json({ detail: 'Gagal menyusun ringkasan dashboard (galat contoh dari mock).' }, { status: 500 })
    }
    return HttpResponse.json(contohDashboard(s).laporan)
  }),
  http.get('*/api/v1/qc/material', async () => {
    const s = await skenario(); if (!s) return
    await gantung(s)
    return HttpResponse.json(contohDashboard(s).qc)
  }),
  http.get('*/api/v1/hasil/peringatan', async () => {
    const s = await skenario(); if (!s) return
    return HttpResponse.json(contohDashboard(s).peringatan)
  }),
  // Harus terdaftar SEBELUM mock koneksi alat (handlers.ts), yang menjawab /alat/status di semua skenario.
  http.get('*/api/v1/alat/status', async () => {
    const s = await skenario(); if (!s) return
    await gantung(s)
    const { alat } = contohDashboard(s)
    if (!alat) return HttpResponse.json({ detail: 'Gagal membaca status alat (galat contoh dari mock).' }, { status: 500 })
    return HttpResponse.json(alat)
  }),
]
