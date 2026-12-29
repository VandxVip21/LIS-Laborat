import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import GrafikLeveyJennings from './GrafikLeveyJennings.vue'

/** viewBox grafik 640 x 240; label tanggal sumbu-x digambar di y = 234 (pita bawah 24 px). */
const TINGGI = 240, PITA_BAWAH = 24, TINGGI_HURUF = 11

const titik = (id: number, z: number, aturan: string | null = null) => ({
  id, z, nilai: String(13.5 + z * 0.4), status: aturan ? 'DITOLAK' : 'DITERIMA', aturan, waktu: `2026-12-${String(10 + id).padStart(2, '0')}T01:00:00Z`,
})

function yLabel(z: number) {
  const w = mount(GrafikLeveyJennings, { props: { titik: [titik(1, 0), titik(2, z, '1-3s'), titik(3, 0.5)] } })
  return Number(w.get('text.label-aturan').attributes('y'))
}

describe('GrafikLeveyJennings: label aturan Westgard (T-07)', () => {
  it('titik di atas +4 SD (ditaruh di tepi atas): label tidak keluar dari atas grafik', () => {
    expect(yLabel(4.6) - TINGGI_HURUF).toBeGreaterThanOrEqual(0)
  })

  it('titik di bawah −4 SD (tepi bawah): label tidak menimpa tanggal sumbu-x', () => {
    expect(yLabel(-4.4)).toBeLessThanOrEqual(TINGGI - PITA_BAWAH)
  })

  it('titik biasa tetap seperti semula: z ≥ 0 label di atas titik, z < 0 di bawah titik', () => {
    const w = mount(GrafikLeveyJennings, { props: { titik: [titik(1, 3.2, '1-3s'), titik(2, -3.2, '1-3s')] } })
    const [atas, bawah] = w.findAll('text.label-aturan').map((t) => Number(t.attributes('y')))
    const [tAtas, tBawah] = w.findAll('circle.titik').map((c) => Number(c.attributes('cy')))
    expect(atas).toBeLessThan(tAtas)
    expect(bawah).toBeGreaterThan(tBawah)
  })
})
