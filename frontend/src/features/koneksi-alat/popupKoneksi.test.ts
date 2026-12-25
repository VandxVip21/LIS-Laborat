// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { ConnectionTest, InstrumentInput, TestErrorCode, TestStage } from '@/api/instruments'
import { panduanGalat, pengumuman, statusLangkah, tampilanDari, teksLangkah, teksLangkahPertama } from './popupKoneksi'

const koneksi = (c: Partial<InstrumentInput['connection']> & { type: InstrumentInput['connection']['type'] }) => ({
  connection: { host: null, port: null, serial_port: null, baud: null, framing: null, allowed_ips: null, ...c },
})
const KLIEN = koneksi({ type: 'tcp_client', host: '192.168.10.21', port: 5000 })
const SERVER = koneksi({ type: 'tcp_server', port: 5100 })
const SERIAL = koneksi({ type: 'serial', serial_port: '/dev/ttyUSB0', baud: 9600, framing: '8N1' })
const tes = (stage: TestStage, ubah: Partial<ConnectionTest> = {}): ConnectionTest => ({
  test_id: 't1', stage, started_at: '2026-12-24T07:00:00Z', timeout_seconds: 10, latency_ms: null, connected_at: null,
  error_code: null, error_message: null, log: [], ...ubah,
})
const TERSAMBUNG = { latency_ms: 38, connected_at: '2026-12-24T07:00:01Z' }

describe('teks langkah 1 per jenis koneksi', () => {
  it('client, server, serial', () => {
    expect(teksLangkahPertama(KLIEN)).toBe('Menyambungkan koneksi ke 192.168.10.21:5000')
    expect(teksLangkahPertama(SERVER)).toBe('Menunggu alat menyambung ke port 5100')
    expect(teksLangkahPertama(SERIAL)).toBe('Membuka port /dev/ttyUSB0 (9600)')
    expect(teksLangkah(KLIEN).slice(1)).toEqual(['Tersambung', 'Menyimpan pengaturan'])
  })
})

describe('tahap → status langkah dan tampilan', () => {
  it.each<[TestStage, Partial<ConnectionTest>, string[], string]>([
    ['connecting', {}, ['berjalan', 'menunggu', 'menunggu'], 'berjalan'],
    ['connected', TERSAMBUNG, ['selesai', 'selesai', 'menunggu'], 'berjalan'],
    ['saving', TERSAMBUNG, ['selesai', 'selesai', 'berjalan'], 'berjalan'],
    ['done', TERSAMBUNG, ['selesai', 'selesai', 'selesai'], 'berhasil'],
    ['ready', {}, ['selesai', 'menunggu', 'selesai'], 'siap'],
    ['failed', {}, ['gagal', 'menunggu', 'menunggu'], 'gagal'],
    ['failed', TERSAMBUNG, ['selesai', 'selesai', 'gagal'], 'gagal'],
    ['cancelled', {}, ['dibatalkan', 'menunggu', 'menunggu'], 'dibatalkan'],
    ['cancelled', TERSAMBUNG, ['selesai', 'selesai', 'dibatalkan'], 'dibatalkan'],
  ])('%s %o', (stage, ubah, langkah, tampilan) => {
    expect(statusLangkah(tes(stage, ubah))).toEqual(langkah)
    expect(tampilanDari(tes(stage, ubah))).toBe(tampilan)
  })
  it('sebelum POST dijawab: memulai, langkah 1 berjalan', () => {
    expect(tampilanDari(null, true)).toBe('memulai')
    expect(statusLangkah(null)).toEqual(['berjalan', 'menunggu', 'menunggu'])
  })
  it('ready tidak pernah ditampilkan sebagai gagal', () => {
    expect(statusLangkah(tes('ready'))).not.toContain('gagal')
  })
})

describe('panduan per kode galat', () => {
  const KODE: TestErrorCode[] = ['timeout', 'connection_refused', 'host_unreachable', 'port_in_use', 'serial_port_not_found',
    'serial_permission_denied', 'service_not_running', 'unknown']
  it('setiap kode punya judul, penjelasan, dan daftar periksa sendiri', () => {
    const judul = KODE.map((k) => panduanGalat(k, KLIEN).judul)
    expect(new Set(judul).size).toBe(KODE.length)
    for (const k of KODE) {
      const p = panduanGalat(k, KLIEN)
      expect(p.ringkas.length, k).toBeGreaterThan(10)
      expect(p.periksa.length, k).toBeGreaterThan(0)
    }
  })
  it('layanan mati: tanpa Coba lagi; kode lain dengan Coba lagi', () => {
    expect(panduanGalat('service_not_running', KLIEN).cobaLagi).toBe(false)
    expect(KODE.filter((k) => k !== 'service_not_running').every((k) => panduanGalat(k, KLIEN).cobaLagi)).toBe(true)
  })
  it('daftar periksa menyebut isian alat; timeout serial berbeda dari TCP', () => {
    expect(panduanGalat('timeout', KLIEN).periksa.join(' ')).toContain('192.168.10.21:5000')
    expect(panduanGalat('timeout', SERIAL).periksa.join(' ')).toContain('9600 8N1')
    expect(panduanGalat('port_in_use', SERVER).ringkas).toContain('5100')
    expect(panduanGalat('serial_port_not_found', SERIAL).periksa.join(' ')).toContain('/dev/ttyUSB0')
  })
  it('penjelasan untuk petugas berbeda per kode dan tanpa istilah teknis (errno, connect, bind)', () => {
    const ringkas = KODE.map((k) => panduanGalat(k, KLIEN).ringkas)
    expect(new Set(ringkas).size).toBe(KODE.length)
    for (const r of ringkas) expect(r).not.toMatch(/errno|ECONN|EHOST|EADDR|ENOENT|EACCES|connect\(|bind\(|open\(/i)
  })
})

describe('pengumuman aria-live', () => {
  it('menyebut langkah yang sedang berjalan', () => {
    const l = teksLangkah(KLIEN)
    expect(pengumuman(tes('connecting'), l)).toBe('Langkah 1 dari 3: Menyambungkan koneksi ke 192.168.10.21:5000.')
    expect(pengumuman(tes('connected', TERSAMBUNG), l)).toBe('Langkah 2 dari 3: Tersambung.')
    expect(pengumuman(tes('saving', TERSAMBUNG), l)).toBe('Langkah 3 dari 3: Menyimpan pengaturan.')
    expect(pengumuman(tes('done', TERSAMBUNG), l)).toBe('')
  })
})
