// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { StatusAlatBaru } from '@/api/instruments'
import type { KritisBelumLapor, LaporanDashboard, MaterialQc } from '@/api/dashboard'
import {
  barisAlatLab, barisKecilAlur, itemPerluTindakan, kotakHariIni, labelLevel, qcBermasalah, tahapAlur, tahapTerbanyak, tanggalPanjang, type MasukanTindakan,
} from './logika'

/** Jam dinding WIB → Date. */
const wib = (jam: string, tgl = '2026-12-24') => new Date(`${tgl}T${jam}:00+07:00`)

function laporan(ubah: Partial<LaporanDashboard> = {}): LaporanDashboard {
  return {
    tanggal: '2026-12-24',
    order: { total: 10, cito: 1, batal: 0 },
    antrean: { sampling: 0, penerimaan: 0, isi: 0, verifikasi: 0, validasi: 0 },
    kritis: { belum_lapor: 0, terlambat: 0, batas_menit: 30, belum_lapor_daftar: null, hari_ini: null },
    revisi_belum_disampaikan: 0,
    tat: { jumlah: 0, median_menit: null },
    qc: { material: 0, diterima: 0, peringatan: 0, ditolak: 0, belum: 0 },
    alat: [],
    layanan_alat_mati: false,
    tolak: 0,
    pasien_belum_selesai_kemarin: null,
    ...ubah,
  }
}
const kritis = (k: Partial<LaporanDashboard['kritis']>): LaporanDashboard['kritis'] =>
  ({ belum_lapor: 0, terlambat: 0, batas_menit: 30, belum_lapor_daftar: null, hari_ini: null, ...k })
const kasus = (k: Partial<KritisBelumLapor>): KritisBelumLapor => ({
  hasil_id: 1, order_id: 501, kode: 'K', nama: 'Kalium', nilai: '6,8', satuan: 'mmol/L', no_rm: '00-12-34', ruang: 'ICU',
  input_at: '2026-12-24T01:18:00Z', menit: 42, terlambat: true, ...k,
})
const masukan = (m: Partial<MasukanTindakan> & { laporan: LaporanDashboard }): MasukanTindakan =>
  ({ alat: null, qc: null, peran: 'ANALIS', kritisWa: false, ...m })
const jenis = (m: MasukanTindakan) => itemPerluTindakan(m).map((i) => i.jenis)

// ------------------------------------------------------------------ tanggal
describe('tanggal panjang', () => {
  it('hari, tanggal, bulan, tahun dalam bahasa Indonesia (WIB)', () => {
    expect(tanggalPanjang(wib('08:00'))).toBe('Kamis, 24 Desember 2026')
    // 20.00 UTC tanggal 24 = 03.00 WIB tanggal 25
    expect(tanggalPanjang(new Date('2026-12-24T20:00:00Z'))).toBe('Jumat, 25 Desember 2026')
  })
})

// ------------------------------------------------------------------ alur sampel
const antrean = (a: Partial<LaporanDashboard['antrean']>): LaporanDashboard['antrean'] =>
  ({ sampling: 0, penerimaan: 0, isi: 0, verifikasi: 0, validasi: 0, ...a })

describe('antrean terbanyak', () => {
  it('tahap dengan antrean paling besar', () => {
    expect(tahapTerbanyak(antrean({ sampling: 4, penerimaan: 7, isi: 12, verifikasi: 5, validasi: 3 }))).toBe('isi')
  })
  it('semua nol: tidak ada tahap yang ditandai', () => {
    expect(tahapTerbanyak(antrean({}))).toBeNull()
  })
  it('seri: tahap paling awal di alur yang ditandai', () => {
    expect(tahapTerbanyak(antrean({ penerimaan: 6, verifikasi: 6, validasi: 2 }))).toBe('penerimaan')
    expect(tahapTerbanyak(antrean({ sampling: 1, isi: 1 }))).toBe('sampling')
  })
  it('satu-satunya tahap yang berisi tetap ditandai walau hanya 1', () => {
    expect(tahapTerbanyak(antrean({ validasi: 1 }))).toBe('validasi')
  })
})

describe('tahap alur sampel', () => {
  it('lima tahap berurutan, terbanyak dan kosong ditandai', () => {
    const t = tahapAlur(antrean({ sampling: 0, penerimaan: 7, isi: 12, verifikasi: 5, validasi: 3 }), 'ANALIS')
    expect(t.map((x) => x.kunci)).toEqual(['sampling', 'penerimaan', 'isi', 'verifikasi', 'validasi'])
    expect(t.filter((x) => x.terbanyak).map((x) => x.kunci)).toEqual(['isi'])
    expect(t.filter((x) => x.kosong).map((x) => x.kunci)).toEqual(['sampling'])
    expect(t.find((x) => x.kunci === 'sampling')!.satuan).toBe('order')
    expect(t.find((x) => x.kunci === 'penerimaan')!.satuan).toBe('tabung')
  })
  it('semua tahap berupa tautan untuk analis', () => {
    const t = tahapAlur(antrean({}), 'ANALIS')
    expect(t.map((x) => x.ke)).toEqual([
      { name: 'sampling' }, { name: 'penerimaan' },
      { name: 'hasil', query: { tahap: 'isi' } }, { name: 'hasil', query: { tahap: 'verifikasi' } },
      { name: 'hasil', query: { tahap: 'validasi' } },
    ])
  })
  it('dokter PK: menunggu sampling dan belum diterima lab bukan tautan (tidak punya akses halamannya)', () => {
    const t = tahapAlur(antrean({}), 'DOKTER_PK')
    expect(t.filter((x) => x.ke === null).map((x) => x.kunci)).toEqual(['sampling', 'penerimaan'])
  })
  it('koordinator mewarisi akses analis', () => {
    expect(tahapAlur(antrean({}), 'KOORDINATOR').every((x) => x.ke !== null)).toBe(true)
  })
})

// ------------------------------------------------------------------ QC
const material = (m: Partial<MaterialQc>): MaterialQc => ({
  id: 1, alat_id: 101, test_id: 7, nama_kontrol: 'Kontrol Kimia', no_lot: 'LOT-01', level: 'L1', target_mean: '100',
  target_sd: '2', tgl_expired: null, aktif: true, test_kode: 'GLU', test_nama: 'Glukosa', alat_nama: 'Kimia 01',
  status_hari_ini: null, ...m,
})

describe('QC', () => {
  it('level L1/L2/L3 → Level 1/2/3', () => {
    expect(labelLevel('L1')).toBe('Level 1')
    expect(labelLevel('L2')).toBe('Level 2')
    expect(labelLevel('L3')).toBe('Level 3')
  })
  it('hanya material aktif dan belum kedaluwarsa yang belum diinput atau ditolak', () => {
    const daftar = [
      material({ id: 1 }),
      material({ id: 2, level: 'L2', status_hari_ini: 'DITOLAK' }),
      material({ id: 3, status_hari_ini: 'DITERIMA' }),
      material({ id: 4, status_hari_ini: 'PERINGATAN' }),
      material({ id: 5, aktif: false }),
      material({ id: 6, tgl_expired: '2026-12-23' }),
      material({ id: 7, tgl_expired: '2026-12-24', test_nama: 'Kreatinin', nama_kontrol: 'Kontrol Renal', alat_nama: 'Kimia 02' }),
    ]
    expect(qcBermasalah(daftar, '2026-12-24')).toEqual([
      { id: 1, label: 'Glukosa, Kontrol Kimia Level 1 (Kimia 01)', status: 'belum' },
      { id: 2, label: 'Glukosa, Kontrol Kimia Level 2 (Kimia 01)', status: 'ditolak' },
      { id: 7, label: 'Kreatinin, Kontrol Renal Level 1 (Kimia 02)', status: 'belum' },
    ])
  })
})

// ------------------------------------------------------------------ perlu tindakan
describe('perlu tindakan: urutan prioritas', () => {
  const semua = laporan({
    kritis: kritis({ belum_lapor: 1, terlambat: 1 }),
    layanan_alat_mati: true,
    alat: [{ id: 103, nama: 'Kimia 01', status_koneksi: 'TERPUTUS', hidup: false, perlu_tindakan: 0 }],
    qc: { material: 2, diterima: 0, peringatan: 0, ditolak: 0, belum: 2 },
  })

  it('kosong bila tidak ada yang perlu ditindak', () => {
    expect(itemPerluTindakan(masukan({ laporan: laporan() }))).toEqual([])
  })
  it('kritis terlambat, lalu layanan mati, lalu QC', () => {
    expect(jenis(masukan({ laporan: semua }))).toEqual(['kritis_terlambat', 'layanan_mati', 'qc'])
  })
  it('layanan mati menutupi alat terputus (status alat basi saat layanan mati)', () => {
    expect(jenis(masukan({ laporan: semua }))).not.toContain('alat_terputus')
  })
  it('kritis belum lewat batas berada di atas masalah alat dan QC', () => {
    const l = laporan({
      kritis: kritis({ belum_lapor: 1, terlambat: 0 }),
      alat: [{ id: 103, nama: 'Kimia 01', status_koneksi: 'TERPUTUS', hidup: true, perlu_tindakan: 0 }],
      qc: { material: 1, diterima: 0, peringatan: 0, ditolak: 1, belum: 0 },
    })
    expect(jenis(masukan({ laporan: l }))).toEqual(['kritis', 'alat_terputus', 'qc'])
  })
  it('kritis terlambat berwarna merah penuh, kritis belum lewat batas tidak', () => {
    const merah = itemPerluTindakan(masukan({ laporan: laporan({ kritis: kritis({ belum_lapor: 1, terlambat: 1 }) }) }))[0]
    const biasa = itemPerluTindakan(masukan({ laporan: laporan({ kritis: kritis({ belum_lapor: 1, terlambat: 0 }) }) }))[0]
    expect(merah.nada).toBe('kritis')
    expect(biasa.nada).toBe('peringatan')
  })
})

describe('perlu tindakan: nilai kritis', () => {
  it('beberapa kasus digabung menjadi satu item', () => {
    const l = laporan({ kritis: kritis({ belum_lapor: 3, terlambat: 1 }) })
    const item = itemPerluTindakan(masukan({ laporan: l }))
    expect(item).toHaveLength(1)
    expect(item[0].jenis).toBe('kritis_terlambat')
    expect(item[0].judul).toBe('3 nilai kritis belum dilaporkan')
    expect(item[0].keterangan).toContain('1 sudah lewat batas lapor 30 menit.')
  })
  it('gabungan tanpa yang terlambat tetap satu item, tidak merah', () => {
    const item = itemPerluTindakan(masukan({ laporan: laporan({ kritis: kritis({ belum_lapor: 2, terlambat: 0 }) }) }))
    expect(item).toHaveLength(1)
    expect(item[0].jenis).toBe('kritis')
    expect(item[0].nada).toBe('peringatan')
    expect(item[0].keterangan).toContain('Belum ada yang lewat batas lapor 30 menit.')
  })
  it('tanpa rincian dari backend: "Detail belum tersedia" dan batas lapor dari pengaturan', () => {
    const item = itemPerluTindakan(masukan({ laporan: laporan({ kritis: kritis({ belum_lapor: 1, terlambat: 1, batas_menit: 45 }) }) }))[0]
    expect(item.detailTersedia).toBe(false)
    expect(item.daftar).toEqual([])
    expect(item.judul).toBe('Nilai kritis belum dilaporkan')
    expect(item.keterangan).toContain('Sudah lewat batas lapor 45 menit.')
  })
  it('dengan rincian: yang terlama disebut, daftar dengan no. RM tanpa nama pasien, urut dari yang terlama', () => {
    const daftar = [kasus({ hasil_id: 1, menit: 12, terlambat: false, nama: 'Natrium', nilai: '118', no_rm: '00-55-01', ruang: null }),
      kasus({ hasil_id: 2, menit: 42 }),
      kasus({ hasil_id: 3, menit: 31, nama: 'Glukosa', nilai: '35', satuan: 'mg/dL', no_rm: null, ruang: 'IGD' })]
    const l = laporan({ kritis: kritis({ belum_lapor: 3, terlambat: 2, belum_lapor_daftar: daftar }) })
    const item = itemPerluTindakan(masukan({ laporan: l }))[0]
    expect(item.detailTersedia).toBe(true)
    expect(item.judul).toBe('3 nilai kritis belum dilaporkan, yang terlama 42 menit')
    expect(item.daftar).toEqual([
      'Kalium 6,8 mmol/L, RM 00-12-34, ruang ICU, 42 menit (lewat batas)',
      'Glukosa 35 mg/dL, RM tidak tercatat, ruang IGD, 31 menit (lewat batas)',
      'Natrium 118 mmol/L, RM 00-55-01, ruang tidak tercatat, 12 menit',
    ])
  })
  it('satu kasus dengan rincian: judul menyebut pemeriksaan dan lamanya', () => {
    const l = laporan({ kritis: kritis({ belum_lapor: 1, terlambat: 1, belum_lapor_daftar: [kasus({})] }) })
    expect(itemPerluTindakan(masukan({ laporan: l }))[0].judul).toBe('Nilai kritis Kalium belum dilaporkan, sudah 42 menit')
  })
})

describe('perlu tindakan: tujuan dan label tombol nilai kritis', () => {
  const satu = laporan({ kritis: kritis({ belum_lapor: 1, terlambat: 1, belum_lapor_daftar: [kasus({ order_id: 777 })] }) })
  const satuTanpaRincian = laporan({ kritis: kritis({ belum_lapor: 1, terlambat: 1 }) })
  const tiga = laporan({ kritis: kritis({ belum_lapor: 3, terlambat: 1 }) })
  const aksi = (m: MasukanTindakan) => itemPerluTindakan(m)[0].aksi

  it('flag kritis-WA mati, satu kasus: ke halaman input hasil order itu', () => {
    expect(aksi(masukan({ laporan: satu }))).toEqual({ label: 'Laporkan sekarang', ke: { name: 'hasil-order', params: { id: '777' } }, utama: true })
  })
  it('flag mati, satu kasus tanpa rincian (order belum diketahui): ke Hasil tahap isi', () => {
    expect(aksi(masukan({ laporan: satuTanpaRincian }))!.ke).toEqual({ name: 'hasil', query: { tahap: 'isi' } })
  })
  it('flag mati, beberapa kasus: ke Hasil tahap isi', () => {
    expect(aksi(masukan({ laporan: tiga }))!.ke).toEqual({ name: 'hasil', query: { tahap: 'isi' } })
  })
  it('flag kritis-WA menyala: selalu ke halaman Nilai kritis', () => {
    expect(aksi(masukan({ laporan: satu, kritisWa: true }))!.ke).toEqual({ name: 'nilai-kritis' })
    expect(aksi(masukan({ laporan: tiga, kritisWa: true }))!.ke).toEqual({ name: 'nilai-kritis' })
  })
  it('admin tidak boleh melapor: tombol "Lihat" ke tujuan yang sama', () => {
    expect(aksi(masukan({ laporan: satu, peran: 'ADMIN' }))).toEqual({ label: 'Lihat', ke: { name: 'hasil-order', params: { id: '777' } }, utama: false })
    expect(aksi(masukan({ laporan: tiga, peran: 'ADMIN', kritisWa: true }))!.label).toBe('Lihat')
  })
  it('dokter PK dan koordinator boleh melapor', () => {
    expect(aksi(masukan({ laporan: tiga, peran: 'DOKTER_PK' }))!.label).toBe('Laporkan sekarang')
    expect(aksi(masukan({ laporan: tiga, peran: 'KOORDINATOR' }))!.label).toBe('Laporkan sekarang')
  })
  it('belum lewat batas: tombol "Laporkan", bukan tombol utama merah', () => {
    const l = laporan({ kritis: kritis({ belum_lapor: 1, terlambat: 0 }) })
    expect(aksi(masukan({ laporan: l }))).toMatchObject({ label: 'Laporkan', utama: false })
  })
})

describe('perlu tindakan: alat dan QC', () => {
  const alatLaporan: LaporanDashboard['alat'] = [
    { id: 101, nama: 'Imunologi 01', status_koneksi: 'TERHUBUNG', hidup: true, perlu_tindakan: 0 },
    { id: 102, nama: 'Hematologi 01', status_koneksi: 'MENUNGGU', hidup: true, perlu_tindakan: 0 },
    { id: 103, nama: 'Kimia 01', status_koneksi: 'TERPUTUS', hidup: true, perlu_tindakan: 0 },
    { id: 104, nama: 'Urinalisa 01', status_koneksi: 'GALAT', hidup: true, perlu_tindakan: 0 },
  ]
  const status = (id: number, ket: string): StatusAlatBaru => ({
    id, nama: '', merk: null, profil: null, profil_nama: null, protokol: 'ASTM', koneksi: 'TCP_CLIENT', host: null, port: null,
    bidirectional: false, aktif: true, status_koneksi: 'TERPUTUS', status_ket: ket, status_waktu: null, layanan_hidup: true,
    pesan_terakhir: null, perlu_tindakan: 0, jumlah_mapping: 0,
  })

  it('layanan mati: jumlah alat terdampak dan arahan isi manual, tombol Buka Alat lab', () => {
    const item = itemPerluTindakan(masukan({ laporan: laporan({ layanan_alat_mati: true, alat: alatLaporan }) }))[0]
    expect(item.jenis).toBe('layanan_mati')
    expect(item.judul).toBe('Layanan interfacing tidak berjalan')
    expect(item.keterangan).toEqual([
      '4 alat terdampak. Sementara, hasil bisa diisi manual.',
      'Status alat tidak bisa dipastikan sampai layanan dinyalakan.',
    ])
    expect(item.aksi).toEqual({ label: 'Buka Alat lab', ke: { name: 'alat' }, utama: false })
  })
  it('alat terputus dihitung dari /laporan/dashboard lewat statusDari (Menunggu alat bukan terputus)', () => {
    const item = itemPerluTindakan(masukan({ laporan: laporan({ alat: alatLaporan }) }))[0]
    expect(item.jenis).toBe('alat_terputus')
    expect(item.judul).toBe('2 alat terputus')
    expect(item.daftar).toEqual(['Kimia 01', 'Urinalisa 01'])
  })
  it('satu alat tanpa keterangan: nama tidak diulang di rincian', () => {
    const item = itemPerluTindakan(masukan({ laporan: laporan({ alat: alatLaporan.slice(2, 3) }) }))[0]
    expect(item.judul).toBe('Alat Kimia 01 terputus')
    expect(item.daftar).toEqual([])
  })
  it('keterangan galat diambil dari /alat/status bila tersedia', () => {
    const item = itemPerluTindakan(masukan({
      laporan: laporan({ alat: alatLaporan.slice(2, 3) }),
      alat: [status(103, 'Gagal menyambung ke 192.168.10.41:5200: timeout')],
    }))[0]
    expect(item.judul).toBe('Alat Kimia 01 terputus')
    expect(item.daftar).toEqual(['Kimia 01: Gagal menyambung ke 192.168.10.41:5200: timeout'])
  })
  it('QC: jumlah dari laporan, rincian dari /qc/material, tombol Isi QC', () => {
    const item = itemPerluTindakan(masukan({
      laporan: laporan({ qc: { material: 3, diterima: 1, peringatan: 0, ditolak: 1, belum: 1 } }),
      qc: [material({ id: 1 }), material({ id: 2, level: 'L2', status_hari_ini: 'DITOLAK' }), material({ id: 3, status_hari_ini: 'DITERIMA' })],
    }))[0]
    expect(item.jenis).toBe('qc')
    expect(item.judul).toBe('QC hari ini: 1 belum diinput, 1 ditolak')
    expect(item.daftar).toEqual(['Glukosa, Kontrol Kimia Level 1 (Kimia 01): belum diinput', 'Glukosa, Kontrol Kimia Level 2 (Kimia 01): ditolak'])
    expect(item.aksi).toEqual({ label: 'Isi QC', ke: { name: 'qc' }, utama: false })
  })
  it('QC peringatan (1-2s) bukan "gagal": tidak masuk perlu tindakan', () => {
    const l = laporan({ qc: { material: 1, diterima: 0, peringatan: 1, ditolak: 0, belum: 0 } })
    expect(itemPerluTindakan(masukan({ laporan: l }))).toEqual([])
  })
  it('QC tanpa daftar material (gagal dimuat): tetap muncul dengan jumlah saja', () => {
    const item = itemPerluTindakan(masukan({ laporan: laporan({ qc: { material: 2, diterima: 0, peringatan: 0, ditolak: 0, belum: 2 } }) }))[0]
    expect(item.judul).toBe('QC hari ini: 2 belum diinput')
    expect(item.daftar).toEqual([])
  })
})

// ------------------------------------------------------------------ baris kecil alur sampel
describe('baris kecil di bawah alur sampel', () => {
  const l = laporan({ tolak: 2, revisi_belum_disampaikan: 1 })

  it('tiga angka berurutan, masing-masing dengan tujuannya', () => {
    expect(barisKecilAlur(l, 'ANALIS', 4)).toEqual([
      { kunci: 'tolak', label: 'Tabung ditolak, kemarin dan hari ini', jumlah: 2, tujuan: { ke: { name: 'sampling' } }, isiBanner: null },
      { kunci: 'revisi', label: 'Revisi belum disampaikan ke pengirim', jumlah: 1,
        tujuan: { ke: { name: 'hasil', query: { tahap: 'revisi' } } }, isiBanner: 'revisi_belum_disampaikan' },
      { kunci: 'kemarin', label: 'Pasien order kemarin yang belum selesai', jumlah: 4,
        tujuan: { jangkar: '#pasien-belum-selesai' }, isiBanner: null },
    ])
  })

  it('angka pasien kemarin dari backend didahulukan, cadangan dari panel hanya bila kolom itu belum ada', () => {
    const dariBackend = barisKecilAlur(laporan({ pasien_belum_selesai_kemarin: 2 }), 'ANALIS', 9)
    expect(dariBackend.find((b) => b.kunci === 'kemarin')!.jumlah).toBe(2)
    expect(barisKecilAlur(l, 'ANALIS', null).find((b) => b.kunci === 'kemarin')!.jumlah).toBeNull()
  })

  it('dokter PK: tabung ditolak ke Laporan (penolakan), bukan Sampling', () => {
    expect(barisKecilAlur(l, 'DOKTER_PK', 0)[0].tujuan).toEqual({ ke: { name: 'laporan' } })
  })
})

// ------------------------------------------------------------------ hari ini
describe('kotak "Hari ini"', () => {
  const kotak = (ubah: Partial<LaporanDashboard>, kunci: string) => kotakHariIni(laporan(ubah)).find((k) => k.kunci === kunci)!

  it('empat kotak berurutan', () => {
    expect(kotakHariIni(laporan()).map((k) => k.label)).toEqual(['Order masuk', 'TAT median', 'QC lulus', 'Nilai kritis'])
  })

  it('order masuk dengan jumlah CITO', () => {
    expect(kotak({ order: { total: 48, cito: 6, batal: 1 } }, 'order')).toMatchObject({ nilai: '48', keterangan: ['6 CITO'] })
    expect(kotak({ order: { total: 0, cito: 0, batal: 0 } }, 'order')).toMatchObject({ nilai: '0', keterangan: ['Belum ada order hari ini'] })
  })

  it('TAT median, atau "Belum ada hasil" sampai hasil pertama divalidasi', () => {
    expect(kotak({ tat: { jumlah: 18, median_menit: 74 } }, 'tat'))
      .toMatchObject({ nilai: '74 menit', keterangan: ['dari diterima lab sampai divalidasi', '18 hasil divalidasi hari ini'] })
    expect(kotak({ tat: { jumlah: 0, median_menit: null } }, 'tat'))
      .toMatchObject({ nilai: 'Belum ada hasil', keterangan: ['menunggu hasil pertama divalidasi'] })
  })

  it('QC: peringatan dihitung lulus dan disebut ("2 dari 3", "1 peringatan")', () => {
    expect(kotak({ qc: { material: 3, diterima: 1, peringatan: 1, ditolak: 0, belum: 1 } }, 'qc'))
      .toMatchObject({ nilai: '2 dari 3', keterangan: ['1 peringatan, 1 belum diinput'], nada: 'peringatan' })
    expect(kotak({ qc: { material: 2, diterima: 0, peringatan: 0, ditolak: 0, belum: 2 } }, 'qc'))
      .toMatchObject({ nilai: '0 dari 2', keterangan: ['2 belum diinput'] })
    expect(kotak({ qc: { material: 2, diterima: 1, peringatan: 0, ditolak: 1, belum: 0 } }, 'qc'))
      .toMatchObject({ keterangan: ['1 ditolak'], nada: 'kritis' })
    expect(kotak({ qc: { material: 2, diterima: 2, peringatan: 0, ditolak: 0, belum: 0 } }, 'qc'))
      .toMatchObject({ nilai: '2 dari 2', keterangan: ['Semua lulus'], nada: 'baik' })
    expect(kotak({ qc: { material: 0, diterima: 0, peringatan: 0, ditolak: 0, belum: 0 } }, 'qc'))
      .toMatchObject({ nilai: 'Tidak ada', keterangan: ['Belum ada material QC aktif'], nada: 'biasa' })
  })

  it('nilai kritis: "N belum dilaporkan (semua tanggal)" selama kritis.hari_ini belum ada', () => {
    expect(kotak({ kritis: kritis({ belum_lapor: 1, terlambat: 1 }) }, 'kritis'))
      .toMatchObject({ label: 'Nilai kritis', nilai: '1', keterangan: ['belum dilaporkan (semua tanggal)'], nada: 'kritis' })
    expect(kotak({ kritis: kritis({ belum_lapor: 0 }) }, 'kritis'))
      .toMatchObject({ nilai: '0', keterangan: ['belum dilaporkan (semua tanggal)'], nada: 'biasa' })
  })

  it('nilai kritis: angka hari ini begitu backend mengirim kritis.hari_ini', () => {
    expect(kotak({ kritis: kritis({ belum_lapor: 1, hari_ini: { jumlah: 3, dilaporkan: 2 } }) }, 'kritis'))
      .toMatchObject({ label: 'Nilai kritis hari ini', nilai: '3', keterangan: ['2 sudah dilaporkan, 1 belum'], nada: 'peringatan' })
  })
})

// ------------------------------------------------------------------ alat lab
describe('baris tabel Alat lab', () => {
  const KINI = wib('08:05')
  const ringkas = (id: number, status: string | null, hidup = true, perlu = 0) =>
    ({ id, nama: `Alat ${id}`, status_koneksi: status, hidup, perlu_tindakan: perlu })
  const baris = (id: number, pesan: string | null, ket: string | null = null) =>
    ({ id, status_ket: ket, pesan_terakhir: pesan } as StatusAlatBaru)

  it('status lewat statusDari, data terakhir dari /alat/status, pesan perlu tindakan dari laporan', () => {
    const l = laporan({ alat: [ringkas(101, 'TERHUBUNG'), ringkas(102, 'MENUNGGU'), ringkas(103, 'TERPUTUS', true, 2), ringkas(104, null)] })
    const st = [baris(101, '2026-12-24T01:01:00Z'), baris(102, '2026-12-22T23:30:00Z'), baris(103, null, 'timeout'), baris(104, null)]
    expect(barisAlatLab(l, st, KINI)).toEqual([
      { id: 101, nama: 'Alat 101', status: 'online', layananMati: false, keterangan: null, dataTerakhir: '08.01', pesan: 0 },
      { id: 102, nama: 'Alat 102', status: 'waiting', layananMati: false, keterangan: null, dataTerakhir: '23-12-2026 06.30', pesan: 0 },
      { id: 103, nama: 'Alat 103', status: 'offline', layananMati: false, keterangan: 'timeout', dataTerakhir: 'Tidak ada', pesan: 2 },
      { id: 104, nama: 'Alat 104', status: 'offline', layananMati: false, keterangan: 'Konektor belum berjalan', dataTerakhir: 'Tidak ada', pesan: 0 },
    ])
  })

  it('layanan interfacing mati: semua alat "Layanan mati"', () => {
    const r = barisAlatLab(laporan({ alat: [ringkas(101, 'TERHUBUNG', false)] }), [baris(101, null)], KINI)[0]
    expect(r).toMatchObject({ status: 'offline', layananMati: true, keterangan: 'Layanan interfacing tidak berjalan' })
  })

  it('/alat/status gagal: data terakhir "Tidak diketahui", status tetap dari laporan', () => {
    const r = barisAlatLab(laporan({ alat: [ringkas(103, 'TERPUTUS')] }), null, KINI)[0]
    expect(r).toMatchObject({ status: 'offline', dataTerakhir: 'Tidak diketahui' })
  })
})
