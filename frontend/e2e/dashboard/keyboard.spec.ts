import type { Page } from '@playwright/test'
import { bukaDashboard, expect, stubLis, test } from './lis'

/**
 * Alur keyboard (ANALIS, dashboard_ramai): Tab dari awal halaman sampai tabel Alat lab. Urutan fokus mengikuti
 * urutan baca (kepala halaman → Perlu tindakan → alur sampel → baris kecil → tabel alat), dan setiap elemen yang
 * difokus punya penanda fokus terlihat (garis tepi atau bayangan) dan berada di layar.
 */
interface Fokus { nama: string; penanda: boolean; diLayar: boolean }

async function fokusSekarang(page: Page): Promise<Fokus> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement
    const gaya = getComputedStyle(el)
    const garis = gaya.outlineStyle !== 'none' && parseFloat(gaya.outlineWidth) >= 2
    const bayangan = gaya.boxShadow !== 'none'
    const r = el.getBoundingClientRect()
    return {
      nama: (el.getAttribute('aria-label') ?? el.innerText).replace(/\s+/g, ' ').trim(),
      penanda: el.matches(':focus-visible') && (garis || bayangan),
      diLayar: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
    }
  })
}

const URUTAN = [
  'Cari pasien atau order', 'Registrasi pasien',
  'Laporkan sekarang', 'Buka Alat lab', 'Isi QC',
  'Menunggu sampling 4 order Buka daftar', 'Belum diterima lab 7 tabung Buka daftar',
  'Hasil belum diisi 12 order antrean terbanyak Buka daftar', 'Menunggu verifikasi 5 order Buka daftar',
  'Menunggu validasi dokter 3 order Buka daftar',
  'Tabung ditolak, kemarin dan hari ini 2', 'Revisi belum disampaikan ke pengirim 1', 'Pasien order kemarin yang belum selesai 0',
  'Lihat semua', 'Imunologi 01', 'Hematologi 01', 'Kimia 01', 'Urinalisa 01', '1 pesan', 'Imunologi 02',
]

test('Tab melewati kepala, Perlu tindakan, alur sampel, dan tabel alat berurutan dengan fokus selalu terlihat', async ({ page, context }) => {
  await stubLis(context, 'ANALIS')
  await bukaDashboard(page, 'dashboard_ramai')
  await expect(page.getByText(/terakhir pukul/)).toBeVisible()

  // Dari awal halaman (melewati menu samping dan pemberitahuan suara) sampai tombol pertama kepala halaman.
  let f: Fokus = { nama: '', penanda: false, diLayar: false }
  for (let i = 0; i < 80 && f.nama !== URUTAN[0]; i++) {
    await page.keyboard.press('Tab')
    f = await fokusSekarang(page)
  }
  expect(f.nama, 'Tab mencapai kepala halaman Dashboard').toBe(URUTAN[0])

  const jejak: Fokus[] = [f]
  for (let i = 1; i < URUTAN.length; i++) {
    await page.keyboard.press('Tab')
    jejak.push(await fokusSekarang(page))
  }
  expect(jejak.map((x) => x.nama)).toEqual(URUTAN)
  expect(jejak.filter((x) => !x.penanda).map((x) => x.nama), 'tanpa penanda fokus terlihat').toEqual([])
  expect(jejak.filter((x) => !x.diLayar).map((x) => x.nama), 'difokus tetapi di luar layar').toEqual([])
})

test('Enter pada tahap alur sampel membuka halamannya', async ({ page, context }) => {
  await stubLis(context, 'ANALIS')
  await bukaDashboard(page, 'dashboard_ramai')
  await page.getByRole('link', { name: /^Hasil belum diisi/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/hasil\?tahap=isi$/)
})
