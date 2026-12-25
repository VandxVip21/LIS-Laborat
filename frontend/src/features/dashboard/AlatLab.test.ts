import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { normalisasiLaporan } from '@/api/dashboard'
import { contohDashboard, type SkenarioDashboard } from '@/mocks/dashboard'
import AlatLab from './AlatLab.vue'

/** Tabel "Alat lab" dipasang sendiri (props saja), dengan data skenario mock yang sama dengan demo. */
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-24T08:00:00+07:00')) })
let w: VueWrapper | null = null
afterEach(() => { w?.unmount(); w = null; vi.useRealTimers() })

type Props = InstanceType<typeof AlatLab>['$props']
function pasang(s: SkenarioDashboard = 'dashboard_aman', ubah: Partial<Props> = {}) {
  const c = contohDashboard(s)
  w = mount(AlatLab, {
    props: { laporan: normalisasiLaporan(c.laporan), alatStatus: c.alat, status: 'siap', pesanGalat: '', ...ubah },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
  return w
}
const rapikan = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Teks tiap sel; elemen anak (chip status, keterangan) dipisah spasi. */
const sel = (c: Element) => rapikan(c.children.length ? [...c.children].map((x) => x.textContent).join(' ') : c.textContent ?? '')
const baris = (wr: VueWrapper) => wr.findAll('tbody tr').map((tr) => tr.findAll('th, td').map((c) => sel(c.element)))

describe('alat lab', () => {
  it('tabel asli: caption, kepala kolom, alat sebagai kepala baris', () => {
    const wr = pasang()
    expect(rapikan(wr.get('h2').text())).toBe('Alat lab')
    const t = wr.get('table')
    expect(t.find('caption').exists()).toBe(true)
    expect(t.findAll('thead th').map((th) => [rapikan(th.text()), th.attributes('scope')])).toEqual([
      ['Alat', 'col'], ['Sambungan', 'col'], ['Data terakhir', 'col'], ['Pesan perlu tindakan', 'col'],
    ])
    expect(t.findAll('tbody th').every((th) => th.attributes('scope') === 'row')).toBe(true)
  })

  it('hanya alat aktif; sambungan ikon + teks; data terakhir jam; pesan perlu tindakan', () => {
    const wr = pasang()
    expect(baris(wr)).toEqual([
      ['Imunologi 01', 'Terhubung', '07.56', 'Tidak ada'],
      ['Hematologi 01', 'Menunggu alat', '06.25', 'Tidak ada'],
      ['Kimia 01', 'Terhubung', '07.48', 'Tidak ada'],
      ['Urinalisa 01', 'Terhubung', '07.29', 'Tidak ada'],
      ['Imunologi 02', 'Terhubung', '07.22', 'Tidak ada'],
    ])
    expect(wr.findAll('tbody .lencana svg')).toHaveLength(5)
    expect(wr.findAll('tbody th').map((th) => th.getComponent(RouterLinkStub).props('to'))).toEqual(Array(5).fill({ name: 'alat' }))
  })

  it('alat terputus: "Terputus" dengan keterangan; data terakhir sebelum hari ini bertanggal', () => {
    const alatStatus = contohDashboard('dashboard_aman').alat!.map((a) => (a.id === 103
      ? { ...a, status_ket: 'Gagal menyambung ke 192.168.10.41:5200: timeout; dicoba lagi', pesan_terakhir: '2026-12-23T05:05:00Z' }
      : a))
    expect(baris(pasang('dashboard_galat_sebagian', { alatStatus }))[2]).toEqual([
      'Kimia 01', 'Terputus Gagal menyambung ke 192.168.10.41:5200: timeout; dicoba lagi', '23-12-2026 12.05', 'Tidak ada',
    ])
  })

  it('/alat/status gagal: status tetap dari laporan, data terakhir "Tidak diketahui", keterangan dan "Coba lagi"', async () => {
    const wr = pasang('dashboard_galat_sebagian', { alatGagal: true })
    expect(baris(wr)[2]).toEqual(['Kimia 01', 'Terputus', 'Tidak diketahui', 'Tidak ada'])
    expect(rapikan(wr.get('.catatan-galat').text())).toContain('Data terakhir dan keterangan alat tidak bisa dimuat.')
    await wr.get('.catatan-galat button').trigger('click')
    expect(wr.emitted('cobaLagiStatus')).toHaveLength(1)
  })

  it('layanan interfacing mati: semua "Layanan mati"; pesan perlu tindakan bertautan dan menggantikan butir banner', () => {
    const wr = pasang('dashboard_ramai')
    expect(baris(wr).map((r) => r[1])).toEqual(Array(5).fill('Layanan mati'))
    const urin = wr.findAll('tbody tr')[3]
    const sel = urin.findAll('td')[2]
    expect(rapikan(sel.text())).toBe('1 pesan')
    expect(sel.attributes('data-isi-banner')).toBe('pesan_alat_perlu_tindakan')
    expect(sel.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'alat' })
    expect(wr.findAll('[data-isi-banner]')).toHaveLength(1)
  })

  it('"Lihat semua" ke halaman Alat lab', () => {
    const lihat = pasang().findAllComponents(RouterLinkStub).find((l) => rapikan(l.text()) === 'Lihat semua')!
    expect(lihat.props('to')).toEqual({ name: 'alat' })
  })

  it('tanpa alat aktif: pesan kosong, tanpa tabel', () => {
    const wr = pasang('dashboard_kosong')
    expect(wr.find('table').exists()).toBe(false)
    expect(rapikan(wr.text())).toContain('Belum ada alat lab aktif.')
  })

  it('memuat: kerangka, aria-busy; galat: pesan dan "Coba lagi"', async () => {
    expect(pasang('dashboard_aman', { laporan: null, status: 'memuat' }).find('.kerangka-muat').exists()).toBe(true)
    w!.unmount()
    const wr = pasang('dashboard_aman', { laporan: null, status: 'galat', pesanGalat: 'Server bermasalah.' })
    expect(rapikan(wr.text())).toContain('Gagal memuat bagian ini. Server bermasalah.')
    await wr.findAll('button').find((b) => rapikan(b.text()) === 'Coba lagi')!.trigger('click')
    expect(wr.emitted('cobaLagi')).toHaveLength(1)
  })
})
