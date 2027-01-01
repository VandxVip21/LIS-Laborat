// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { dariStatusAlat, keAlatTulis, type StatusAlatBaru } from '@/api/instruments'
import { isianDari, isianKosong, keInstrumentInput, kolomPertama, periksaIsian, type IsianAlat } from './formAlat'
import { alamatKoneksi, ringkasan, sejak } from './tampilan'

const isian = (ubah: Partial<IsianAlat>): IsianAlat => ({
  ...isianKosong(), name: 'Imunologi 03', kategori_id: 3, model: 'Contoh IM-100', ...ubah,
})

describe('validasi form alat', () => {
  it('form kosong: kolom wajib bergalat, fokus ke Nama alat', () => {
    const g = periksaIsian(isianKosong())
    expect(Object.keys(g).sort()).toEqual(['kategori_id', 'name', 'type'])
    expect(kolomPertama(g)).toBe('name')
  })
  it('TCP client: IP dan port wajib dan diperiksa', () => {
    expect(periksaIsian(isian({ type: 'tcp_client' }))).toEqual({ host: 'Isi alamat IP alat.', port: 'Isi nomor port.' })
    const g = periksaIsian(isian({ type: 'tcp_client', host: '192.168.10.300', port: '70000' }))
    expect(g.host).toContain('tidak valid')
    expect(g.port).toContain('1 sampai 65535')
    expect(periksaIsian(isian({ type: 'tcp_client', host: '192.168.10.21', port: '5000' }))).toEqual({})
  })
  it('TCP server: port wajib; IP yang diizinkan boleh kosong, bila diisi harus IPv4/jaringan', () => {
    expect(periksaIsian(isian({ type: 'tcp_server' }))).toEqual({ port: 'Isi nomor port.' })
    expect(periksaIsian(isian({ type: 'tcp_server', port: '5100' }))).toEqual({})
    expect(periksaIsian(isian({ type: 'tcp_server', port: '5100', allowed_ips: '192.168.10.31, 192.168.20.0/24' }))).toEqual({})
    expect(periksaIsian(isian({ type: 'tcp_server', port: '5100', allowed_ips: 'alat-hem' })).allowed_ips).toBeTruthy()
    expect(periksaIsian(isian({ type: 'tcp_server', port: '5100', allowed_ips: '10.0.0.0/33' })).allowed_ips).toBeTruthy()
  })
  it('serial: port serial wajib tanpa spasi/@/:, baud dan framing terisi bawaan', () => {
    expect(periksaIsian(isian({ type: 'serial' }))).toEqual({ serial_port: 'Isi nama port serial.' })
    expect(periksaIsian(isian({ type: 'serial', serial_port: 'COM3@9600' })).serial_port).toBeTruthy()
    expect(periksaIsian(isian({ type: 'serial', serial_port: '/dev/ttyUSB0' }))).toEqual({})
    expect(periksaIsian(isian({ type: 'serial', serial_port: '/dev/ttyUSB0', baud: null, framing: null }))).toMatchObject({
      baud: expect.any(String), framing: expect.any(String),
    })
  })
  it('kolom jenis koneksi lain tidak ikut diperiksa', () => {
    expect(periksaIsian(isian({ type: 'serial', serial_port: '/dev/ttyUSB0', host: 'bukan ip', port: 'x' }))).toEqual({})
  })
  it('fokus mengikuti urutan layar: jenis pemeriksaan sebelum port', () => {
    expect(kolomPertama(periksaIsian(isian({ kategori_id: null, type: 'tcp_server' })))).toBe('kategori_id')
    expect(kolomPertama(periksaIsian(isian({ type: 'tcp_client', host: '1.2.3.4' })))).toBe('port')
  })
})

describe('isian → InstrumentInput → AlatTulis', () => {
  it('serial dengan framing 7E1', () => {
    const i = keInstrumentInput(isian({ type: 'serial', serial_port: ' COM3 ', baud: 19200, framing: '7E1', direction: 'uni' }))
    expect(keAlatTulis(i)).toMatchObject({ koneksi: 'SERIAL', port: 'COM3@19200:7E1', host: null, bidirectional: false, kategori_id: 3 })
  })
  it('TCP server: IP yang diizinkan dirapikan', () => {
    const i = keInstrumentInput(isian({ type: 'tcp_server', port: ' 5100 ', allowed_ips: ' 192.168.10.31 ,192.168.10.32,' }))
    expect(keAlatTulis(i)).toMatchObject({ koneksi: 'TCP_SERVER', port: '5100', ip_diizinkan: '192.168.10.31, 192.168.10.32' })
  })
  it('isianDari alat yang ada mengisi form dengan nilai terakhir (Ubah / Ubah pengaturan)', () => {
    const a = dariStatusAlat({
      id: 1, nama: 'Kimia 01', merk: 'Contoh KK-200', profil: null, profil_nama: null, protokol: 'HL7', koneksi: 'TCP_CLIENT',
      host: '192.168.10.41', port: '5200', bidirectional: false, aktif: true, ip_diizinkan: null, status_koneksi: 'TERPUTUS',
      status_ket: null, status_waktu: null, layanan_hidup: true, pesan_terakhir: null, perlu_tindakan: 0, jumlah_mapping: 1,
      kategori_id: 2,
    } as StatusAlatBaru)
    expect(isianDari(a)).toMatchObject({
      name: 'Kimia 01', kategori_id: 2, model: 'Contoh KK-200', type: 'tcp_client', host: '192.168.10.41', port: '5200',
      protocol: 'hl7', direction: 'uni',
    })
  })
})

describe('teks daftar', () => {
  it('ringkasan menyesuaikan empat status dan melewati nol', () => {
    expect(ringkasan([{ status: 'online' }, { status: 'online' }, { status: 'waiting' }, { status: 'offline' }, { status: 'inactive' }]))
      .toBe('5 alat: 2 terhubung, 1 menunggu alat, 1 terputus, 1 nonaktif')
    expect(ringkasan([{ status: 'offline' }])).toBe('1 alat: 0 terhubung, 1 terputus')
  })
  it('alamat koneksi per jenis', () => {
    const c = { host: null, port: null, serial_port: null, baud: null, framing: null, allowed_ips: null }
    expect(alamatKoneksi({ connection: { ...c, type: 'tcp_client', host: '192.168.10.21', port: 5000 } })).toBe('192.168.10.21:5000')
    expect(alamatKoneksi({ connection: { ...c, type: 'tcp_server', port: 5100 } })).toBe('port 5100')
    expect(alamatKoneksi({ connection: { ...c, type: 'serial', serial_port: '/dev/ttyUSB0', baud: 9600, framing: '8N1' } })).toBe('/dev/ttyUSB0 9600 8N1')
  })
  it('data terakhir relatif', () => {
    const kini = Date.parse('2026-12-24T07:00:00Z')
    expect(sejak(null, kini)).toBe('Belum ada')
    expect(sejak('2026-12-24T06:59:40Z', kini)).toBe('Baru saja')
    expect(sejak('2026-12-24T06:56:00Z', kini)).toBe('4 menit lalu')
    expect(sejak('2026-12-24T04:00:00Z', kini)).toBe('3 jam lalu')
    expect(sejak('2026-12-20T04:00:00Z', kini)).toBe('20-12-2026 11.00')
  })
})
