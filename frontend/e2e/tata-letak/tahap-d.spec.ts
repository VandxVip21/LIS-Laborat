import type { Locator } from '@playwright/test'
import { barisSel, buka, DATA_MASTER, DATA_SUHU, expect, lebarDokumen, stubLis, SUHU_HARIAN, test } from './lis'

/**
 * Tahap D audit tata letak (kosmetik), server mock, peran ADMIN, data fiktif (lis.ts).
 * - T-09 Log suhu: tabel tidak keluar panel, nama lokasi paling banyak dua baris.
 * - T-10 Nilai kritis: jam dan selisih waktu ("+5 menit", "masih berjalan") tidak terlipat per kata.
 * - T-11 Alat lab: perintah di kotak "Layanan interfacing tidak berjalan" tidak terbelah.
 * - T-12 Daftar order dan Master data: filter dan tab muat dalam satu baris.
 */

/**
 * Jumlah baris yang ditempati elemen: posisi atas yang berselisih lebih dari 4 px dihitung baris baru (tab aktif sengaja
 * digeser 1 px ke bawah, jadi masih satu baris).
 */
const barisAtas = async (el: Locator) => {
  const atas = (await el.evaluateAll((d) => d.map((e) => e.getBoundingClientRect().top))).sort((a, b) => a - b)
  return { size: atas.filter((t, i) => i === 0 || t - atas[i - 1]! > 4).length }
}

test.describe('T-09 Log suhu', () => {
  test('tabel tidak keluar panel, nama lokasi paling banyak dua baris', async ({ page, context }) => {
    await stubLis(context, 'ADMIN', { data: DATA_SUHU })
    await buka(page, '/inventory/suhu', 'Inventory lab')
    const panel = page.locator('section.inv-isi')
    await expect(panel.locator('.kisi tbody tr')).toHaveCount(SUHU_HARIAN.lokasi.length)

    expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth), 'isi yang keluar dari panel (px)').toBeLessThanOrEqual(1)
    const { dokumen, layar } = await lebarDokumen(page)
    expect(dokumen, 'lebar dokumen').toBeLessThanOrEqual(layar)
    const baris = await barisSel(panel.locator('.kisi tbody td:first-child strong'))
    expect(Math.max(...baris), `baris nama lokasi ${JSON.stringify(baris)}`).toBeLessThanOrEqual(2)
  })
})

test.describe('T-10 Nilai kritis', () => {
  test('jam dan selisih waktu tidak terlipat per kata', async ({ page, context }) => {
    await stubLis(context, 'ADMIN')
    await buka(page, '/nilai-kritis?scenario=normal', 'Nilai kritis')
    const tabel = page.locator('main table')
    await expect(tabel.locator('tbody tr').first()).toBeVisible()
    // Kolom 4-8: Hasil keluar, Respons analis, Lapor, Validasi dokter, Durasi total.
    const waktu = tabel.locator('tbody td:nth-child(n+4):nth-child(-n+8)').locator('.kode, .sub')
    expect(await waktu.count()).toBeGreaterThan(5)
    const baris = await barisSel(waktu)
    expect(baris.filter((n) => n > 1).length, `teks waktu yang terlipat ${JSON.stringify(baris)}`).toBe(0)
  })
})

test.describe('T-11 Alat lab', () => {
  test('perintah di kotak layanan mati tidak terbelah di lebar 1024-1440', async ({ page, context }) => {
    await stubLis(context, 'ADMIN')
    await buka(page, '/alat?scenario=dashboard_ramai', 'Alat lab')
    const perintah = page.locator('.mati .kode')
    await expect(perintah).toHaveCount(2)
    const terbelah: string[] = []
    for (let lebar = 1024; lebar <= 1440; lebar += 16) {
      await page.setViewportSize({ width: lebar, height: 900 })
      const baris = await barisSel(perintah)
      if (baris.some((n) => n > 1)) terbelah.push(`${lebar}px: ${JSON.stringify(baris)}`)
    }
    expect(terbelah, 'lebar layar tempat perintah terbelah').toEqual([])
  })
})

test.describe('T-12 Filter dan tab', () => {
  test('filter Daftar order satu baris', async ({ page, context }) => {
    await stubLis(context, 'ADMIN')
    await buka(page, '/order', 'Daftar order')
    const filter = page.locator('.filter > *')
    await expect(filter).toHaveCount(4)
    expect(await barisAtas(filter), 'baris filter').toHaveProperty('size', 1)
    // Petunjuk isian pencarian tidak terpotong. scrollWidth input tidak menghitung placeholder, jadi teksnya diukur.
    const cari = page.getByPlaceholder('No. lab, No. RM, atau nama')
    const kurang = await cari.evaluate((e: HTMLInputElement) => {
      const g = getComputedStyle(e)
      const kanvas = document.createElement('canvas').getContext('2d')!
      kanvas.font = g.font
      return kanvas.measureText(e.placeholder).width - (e.clientWidth - parseFloat(g.paddingLeft) - parseFloat(g.paddingRight))
    })
    expect(kurang, 'petunjuk pencarian terpotong (px)').toBeLessThanOrEqual(0)
  })

  test('tab Master data satu baris', async ({ page, context }) => {
    await stubLis(context, 'ADMIN', { data: DATA_MASTER })
    await buka(page, '/master/pemeriksaan', 'Master data')
    const tab = page.getByRole('navigation', { name: 'Jenis master data' }).getByRole('button')
    expect(await tab.count()).toBeGreaterThan(5)
    expect(await barisAtas(tab), 'baris tab').toHaveProperty('size', 1)
  })
})
