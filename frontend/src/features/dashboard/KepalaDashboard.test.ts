import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import type { Peran } from '@/api/tipe'
import KepalaDashboard from './KepalaDashboard.vue'

/** Kepala halaman Dashboard dipasang sendiri (props saja). Jam dipalsukan dan dimajukan secara eksplisit. */
const wib = (jam: string, tgl = '2026-12-24') => new Date(`${tgl}T${jam}:00+07:00`)

let w: VueWrapper | null = null
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(wib('08:05'))
})
afterEach(() => { w?.unmount(); w = null; vi.useRealTimers() })

function pasang(peran: Peran = 'ANALIS', terakhir: Date | null = wib('08:00')) {
  w = mount(KepalaDashboard, { props: { peran, terakhir }, global: { stubs: { RouterLink: RouterLinkStub } } })
  return w
}
const rapikan = (s: string) => s.replace(/\s+/g, ' ').trim()
const keterangan = (wr: VueWrapper) => rapikan(wr.get('.keterangan').text())
const tautan = (wr: VueWrapper, teks: string) => wr.findAllComponents(RouterLinkStub).find((l) => rapikan(l.text()) === teks)

describe('kepala halaman Dashboard', () => {
  it('h1 hanya "Dashboard", tanpa sapaan dan nama pengguna', () => {
    expect(rapikan(pasang().get('h1').text())).toBe('Dashboard')
  })

  it('tanggal lengkap, lalu jam data terakhir berhasil dimuat (bukan jam sekarang)', () => {
    expect(keterangan(pasang())).toBe('Kamis, 24 Desember 2026. Diperbarui otomatis, terakhir pukul 08.00.')
  })

  it('jam ikut berubah hanya saat data baru berhasil dimuat', async () => {
    const wr = pasang()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(keterangan(wr)).toContain('terakhir pukul 08.00')
    await wr.setProps({ terakhir: wib('08:06') })
    expect(keterangan(wr)).toContain('terakhir pukul 08.06')
  })

  it('belum pernah berhasil dimuat: tanpa jam', () => {
    expect(keterangan(pasang('ANALIS', null))).toBe('Kamis, 24 Desember 2026. Diperbarui otomatis tiap menit.')
  })

  it('tanggal berganti saat lewat tengah malam (diperiksa tiap 30 detik)', async () => {
    vi.setSystemTime(wib('23:59'))
    const wr = pasang('ANALIS', wib('23:59'))
    expect(keterangan(wr)).toContain('Kamis, 24 Desember 2026')
    await vi.advanceTimersByTimeAsync(90_000)
    expect(keterangan(wr)).toContain('Jumat, 25 Desember 2026')
  })

  it.each<Peran>(['ANALIS', 'ADMIN'])('%s: tombol cari dan registrasi', (peran) => {
    const wr = pasang(peran)
    expect(tautan(wr, 'Cari pasien atau order')!.props('to')).toEqual({ name: 'order' })
    expect(tautan(wr, 'Registrasi pasien')!.props('to')).toEqual({ name: 'registrasi' })
  })

  it('dokter PK tidak punya akses registrasi: tombolnya tidak ada', () => {
    const wr = pasang('DOKTER_PK')
    expect(tautan(wr, 'Cari pasien atau order')).toBeDefined()
    expect(tautan(wr, 'Registrasi pasien')).toBeUndefined()
  })
})
