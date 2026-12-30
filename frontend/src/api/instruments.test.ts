// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { StatusAlat } from './tipe'
import {
  dariStatusAlat, formatPortSerial, keAlatTulis, keInput, parsePortSerial, statusDari, type InstrumentInput,
  type StatusAlatBaru,
} from './instruments'
import { ipv4Sah, portSah } from '@/lib/jaringan'

const baris = (ubah: Partial<StatusAlatBaru> = {}): StatusAlatBaru => ({
  id: 1, nama: 'Imunologi 01', merk: 'Contoh IM-100', profil: null, profil_nama: null, protokol: 'ASTM',
  koneksi: 'TCP_CLIENT', host: '192.168.10.21', port: '5000', bidirectional: true, aktif: true, ip_diizinkan: null,
  status_koneksi: 'TERHUBUNG', status_ket: null, status_waktu: null, layanan_hidup: true, pesan_terakhir: null,
  perlu_tindakan: 0, jumlah_mapping: 3, ...ubah,
} as StatusAlat & { kategori_id?: number | null })

describe('validasi jaringan', () => {
  it('IPv4: empat oktet 0–255 tanpa nol di depan', () => {
    expect(ipv4Sah('192.168.10.21')).toBe(true)
    expect(ipv4Sah('0.0.0.0')).toBe(true)
    for (const salah of ['', '192.168.10', '192.168.10.256', '192.168.010.1', 'a.b.c.d', '1.2.3.4.5', '-1.2.3.4']) {
      expect(ipv4Sah(salah), salah).toBe(false)
    }
  })
  it('port: bilangan bulat 1–65535', () => {
    expect(portSah(1)).toBe(true)
    expect(portSah('65535')).toBe(true)
    for (const salah of [0, 65536, '', '50a', 1.5, -1, null]) expect(portSah(salah as never), String(salah)).toBe(false)
  })
})

describe('port serial', () => {
  it('membaca perangkat, baud, dan framing; bawaan 9600 8N1', () => {
    expect(parsePortSerial('/dev/ttyUSB0@9600:7E1')).toEqual({ serial_port: '/dev/ttyUSB0', baud: 9600, framing: '7E1' })
    expect(parsePortSerial('COM3@19200')).toEqual({ serial_port: 'COM3', baud: 19200, framing: '8N1' })
    expect(parsePortSerial('/dev/ttyS0')).toEqual({ serial_port: '/dev/ttyS0', baud: 9600, framing: '8N1' })
    expect(parsePortSerial(null)).toEqual({ serial_port: null, baud: 9600, framing: '8N1' })
  })
  it('8N1 tidak ditulis (backend sekarang membaca baud dengan int()); framing lain ditulis', () => {
    expect(formatPortSerial('/dev/ttyUSB0', 9600, '8N1')).toBe('/dev/ttyUSB0@9600')
    expect(formatPortSerial(' COM3 ', 19200, '7e1')).toBe('COM3@19200:7E1')
  })
})

describe('empat status', () => {
  const s = (ubah: Partial<StatusAlat>) => statusDari({ aktif: true, layanan_hidup: true, status_koneksi: 'TERHUBUNG', status_ket: null, ...ubah })
  it('Terhubung, Menunggu alat, Terputus (TERPUTUS dan GALAT), Nonaktif', () => {
    expect(s({}).status).toBe('online')
    expect(s({ status_koneksi: 'MENUNGGU' }).status).toBe('waiting')
    expect(s({ status_koneksi: 'TERPUTUS', status_ket: 'timeout' })).toEqual({ status: 'offline', detail: 'timeout' })
    expect(s({ status_koneksi: 'GALAT', status_ket: 'port tidak ada' })).toEqual({ status: 'offline', detail: 'port tidak ada' })
    expect(s({ aktif: false, status_koneksi: 'TERHUBUNG' }).status).toBe('inactive')
  })
  it('layanan mati: Terputus walau status terakhir TERHUBUNG; belum pernah berjalan: Terputus', () => {
    expect(s({ layanan_hidup: false })).toEqual({ status: 'offline', detail: 'Layanan interfacing tidak berjalan' })
    expect(s({ status_koneksi: null as never })).toEqual({ status: 'offline', detail: 'Konektor belum berjalan' })
  })
})

describe('adapter StatusAlat → Instrument', () => {
  const kategori = [{ id: 3, nama: 'Imunoserologi', urutan: 3 }]
  it('TCP client: IP dan port; jenis pemeriksaan dari kategori', () => {
    const i = dariStatusAlat(baris({ kategori_id: 3 }), kategori)
    expect(i.connection).toMatchObject({ type: 'tcp_client', host: '192.168.10.21', port: 5000, serial_port: null })
    expect(i).toMatchObject({ test_type: 'Imunoserologi', protocol: 'astm', direction: 'bi', status: 'online' })
  })
  it('tanpa kategori: jenis pemeriksaan dari bidang profil', () => {
    const i = dariStatusAlat(baris({ profil: 'contoh', kategori_id: null }), kategori,
      [{ kode: 'contoh', bidang: 'Hematologi' } as never])
    expect(i.test_type).toBe('Hematologi')
  })
  it('TCP server: port dan IP yang diizinkan; serial: perangkat, baud, framing', () => {
    const srv = dariStatusAlat(baris({ koneksi: 'TCP_SERVER', host: null, port: '5100', ip_diizinkan: '192.168.10.31' }))
    expect(srv.connection).toMatchObject({ type: 'tcp_server', host: null, port: 5100, allowed_ips: '192.168.10.31' })
    const ser = dariStatusAlat(baris({ koneksi: 'SERIAL', host: null, port: '/dev/ttyUSB0@9600:7E1', protokol: 'HL7', bidirectional: false }))
    expect(ser.connection).toMatchObject({ type: 'serial', port: null, serial_port: '/dev/ttyUSB0', baud: 9600, framing: '7E1' })
    expect(ser).toMatchObject({ protocol: 'hl7', direction: 'uni' })
  })
  it('protokol lain disimpan apa adanya; alat FOLDER tidak punya isian form', () => {
    const f = dariStatusAlat(baris({ koneksi: 'FOLDER', host: '/srv/lis/hasil', port: null, protokol: 'FILE' }))
    expect(f).toMatchObject({ protocol: 'other', protocol_raw: 'FILE' })
    expect(f.connection).toMatchObject({ type: 'folder', host: '/srv/lis/hasil' })
    expect(keInput(f)).toBeNull()
  })
})

describe('isian form → AlatTulis', () => {
  const input = (c: Partial<InstrumentInput['connection']> & { type: InstrumentInput['connection']['type'] }): InstrumentInput => ({
    name: ' Imunologi 01 ', kategori_id: 3, model: ' ', profile: null, protocol: 'astm', direction: 'bi',
    connection: { host: '192.168.10.21', port: 5000, serial_port: '/dev/ttyUSB0', baud: 9600, framing: '8N1', allowed_ips: '192.168.10.31', ...c },
  })
  it('field yang tidak dipakai jenis koneksi dikosongkan', () => {
    expect(keAlatTulis(input({ type: 'tcp_client' }))).toEqual({
      nama: 'Imunologi 01', merk: null, kategori_id: 3, profil: null, protokol: 'ASTM', koneksi: 'TCP_CLIENT',
      bidirectional: true, host: '192.168.10.21', port: '5000', ip_diizinkan: null,
    })
    expect(keAlatTulis(input({ type: 'tcp_server', port: 5100 }))).toMatchObject({ koneksi: 'TCP_SERVER', host: null, port: '5100', ip_diizinkan: '192.168.10.31' })
    expect(keAlatTulis(input({ type: 'serial', framing: '7E1' }))).toMatchObject({ koneksi: 'SERIAL', host: null, port: '/dev/ttyUSB0@9600:7E1', ip_diizinkan: null })
  })
  it('bolak-balik: Instrument → isian → AlatTulis mempertahankan setelan', () => {
    const i = dariStatusAlat(baris({ koneksi: 'SERIAL', host: null, port: 'COM3@19200:7E1', bidirectional: false }))
    expect(keAlatTulis(keInput(i)!)).toMatchObject({ koneksi: 'SERIAL', port: 'COM3@19200:7E1', bidirectional: false })
  })
})
