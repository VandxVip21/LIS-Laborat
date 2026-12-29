import type { Locator, Page } from '@playwright/test'
import {
  buka, DATA_MASTER, expect, kataTerpatah, lebarDokumen, PENGGUNA_TERKUNCI, stubLis, terpotongElipsis, test, TULIS_DITOLAK,
} from './lis'

/**
 * Tahap B audit tata letak, server mock, peran ADMIN, data fiktif (lis.ts, DATA_MASTER).
 * - T-04: dialog form panjang (Master data › Pemeriksaan, Inventory › Pengaturan › Barang) muat di layar dengan jarak,
 *   isi form digulir di dalam dialog, kepala dan tombol Tutup/Simpan selalu terlihat, galat simpan di dekat Simpan.
 * - T-05: tabel master tidak memotong nama, kolom pendek sempit, kolom Nama paling lebar, halaman tidak melebar.
 * - T-06: tabel Pengguna tidak mematah kata di tengah, username dan waktu satu baris, kolom aksi selebar isinya.
 */

const kartuDialog = (page: Page) => page.locator('.n-modal-container .n-card')

/** Lebar tiap kolom tabel menurut judulnya (kolom aksi berjudul kosong). */
async function lebarKolom(tabel: Locator): Promise<Record<string, number>> {
  return tabel.locator('thead th').evaluateAll((th) =>
    Object.fromEntries(th.map((e) => [(e.textContent ?? '').trim(), Math.round(e.getBoundingClientRect().width)])))
}

/** Jumlah baris teks di tiap sel yang cocok (1 = tidak terlipat). */
async function barisSel(sel: Locator): Promise<number[]> {
  return sel.evaluateAll((daftar) => daftar.map((s) => {
    const r = document.createRange()
    r.selectNodeContents(s)
    return new Set([...r.getClientRects()].filter((k) => k.width > 0).map((k) => Math.round(k.top))).size
  }))
}

/** Tombol aksi (Ubah) tiap baris dan sel kolom pertama tetap di dalam layar walau tabel lebih lebar dari wadahnya. */
async function aksiDanIdentitasTerlihat(page: Page, tabel: Locator) {
  const layar = page.viewportSize()!
  const tombol = await tabel.locator('tbody tr td:last-child button').evaluateAll((b) => b.map((e) => e.getBoundingClientRect().right))
  for (const kanan of tombol) expect(kanan, 'tombol aksi di dalam layar').toBeLessThanOrEqual(layar.width)
  const wadah = tabel.locator('.n-scrollbar-container').last()
  await wadah.evaluate((e) => e.scrollTo({ left: e.scrollWidth }))
  const kiri = await tabel.locator('tbody tr td:first-child').evaluateAll((s) => s.map((e) => e.getBoundingClientRect().left))
  const tepi = (await tabel.boundingBox())!.x
  for (const x of kiri) expect(x, 'kolom pertama tetap terlihat setelah digulir ke kanan').toBeGreaterThanOrEqual(tepi - 1)
  await wadah.evaluate((e) => e.scrollTo({ left: 0 }))
}

/** Sisa ruang kosong di kolom aksi tiap baris (lebar isi sel dikurangi lebar tombol-tombolnya) dan apakah tombol sebaris. */
async function ruangAksi(tabel: Locator) {
  return tabel.locator('tbody tr td:last-child').evaluateAll((sel) => sel.map((td) => {
    const gaya = getComputedStyle(td)
    const tersedia = td.clientWidth - Number.parseFloat(gaya.paddingLeft) - Number.parseFloat(gaya.paddingRight)
    const tombol = [...td.querySelectorAll('button')].map((b) => b.getBoundingClientRect())
    const kiri = Math.min(...tombol.map((b) => b.left))
    const kanan = Math.max(...tombol.map((b) => b.right))
    return { sisa: Math.round(tersedia - (kanan - kiri)), sebaris: new Set(tombol.map((b) => Math.round(b.top))).size === 1 }
  }))
}

test.describe('T-04 dialog form panjang', () => {
  for (const [url, judul, tombol] of [
    ['/master/pemeriksaan', 'Master data', 'Tambah pemeriksaan'],
    ['/inventory/master', 'Inventory lab', 'Tambah barang'],
  ] as const) {
    test(`${url}: dialog muat di layar, Simpan selalu terlihat, galat di dekat Simpan`, async ({ page, context }) => {
      await stubLis(context, 'ADMIN', { data: DATA_MASTER, tulis: TULIS_DITOLAK })
      await buka(page, url, judul)
      await page.getByRole('button', { name: tombol }).click()
      const kartu = kartuDialog(page)
      await expect(kartu).toBeVisible()
      await page.waitForTimeout(400) // animasi muncul selesai, supaya ukuran yang dibaca ukuran akhir

      const layar = page.viewportSize()!
      const k = (await kartu.boundingBox())!
      expect(k.y, 'jarak dialog dari tepi atas layar').toBeGreaterThanOrEqual(16)
      expect(k.y + k.height, 'tepi bawah dialog').toBeLessThanOrEqual(layar.height - 16)

      // Form lebih tinggi dari dialog: isinya digulir di dalam dialog, kepala dan kaki tetap di tempat.
      const isi = kartu.locator('.n-card-content')
      const simpan = kartu.getByRole('button', { name: 'Simpan' })
      expect(await isi.evaluate((e) => e.scrollHeight > e.clientHeight), 'isi form bisa digulir di dalam dialog').toBe(true)
      await expect(simpan).toBeInViewport({ ratio: 1 })
      await isi.evaluate((e) => e.scrollTo({ top: e.scrollHeight }))
      await expect(kartu.locator('.n-card-header')).toBeInViewport({ ratio: 1 })
      await expect(simpan).toBeInViewport({ ratio: 1 })

      // Simpan ditolak backend: pesan galat di kaki dialog, terlihat tanpa menggulir.
      await isi.evaluate((e) => e.scrollTo({ top: 0 }))
      await simpan.click()
      const galat = kartu.locator('.n-card__footer').getByRole('alert')
      await expect(galat).toHaveText(TULIS_DITOLAK.json.detail)
      await expect(galat).toBeInViewport({ ratio: 1 })
      await expect(kartu.getByRole('alert')).toHaveCount(1)
    })
  }

  test('tab Nilai rujukan pada pemeriksaan yang sudah ada: kaki dialog hanya berisi Tutup', async ({ page, context }) => {
    await stubLis(context, 'ADMIN', { data: DATA_MASTER })
    await buka(page, '/master/pemeriksaan', 'Master data')
    await page.locator('main tbody tr').filter({ hasText: 'Hemoglobin' }).getByRole('button', { name: 'Ubah' }).click()
    const kartu = kartuDialog(page)
    await expect(kartu.getByRole('button', { name: 'Simpan' })).toBeVisible()
    await kartu.locator('.n-tabs-tab', { hasText: 'Nilai rujukan' }).click() // NTabs tidak memberi role="tab"
    await expect(kartu.locator('.n-card__footer').getByRole('button', { name: 'Tutup' })).toBeVisible()
    await expect(kartu.getByRole('button', { name: 'Simpan', exact: true })).toHaveCount(0)
  })
})

test.describe('T-05 tabel master', () => {
  for (const [url, judul] of [
    ['/master/pemeriksaan', 'Master data'], ['/master/alat', 'Master data'], ['/inventory/master', 'Inventory lab'],
  ] as const) {
    test(`${url}: nama utuh, kolom pendek sempit, kata tidak dipatah, halaman tidak melebar`, async ({ page, context }) => {
      await stubLis(context, 'ADMIN', { data: DATA_MASTER })
      await buka(page, url, judul)
      const tabel = page.locator('main .n-data-table')
      await expect(tabel.locator('tbody tr').first()).toBeVisible()

      expect(await terpotongElipsis(tabel), 'sel yang isinya terpotong').toEqual([])
      expect(await kataTerpatah(tabel), 'kata yang terbelah ke dua baris').toEqual([])
      const lebar = await lebarKolom(tabel)
      expect(lebar.Aktif, 'kolom Aktif').toBeLessThanOrEqual(80)
      expect(lebar.Nama, `kolom Nama paling lebar (${JSON.stringify(lebar)})`).toBe(Math.max(...Object.values(lebar)))
      const { dokumen, layar } = await lebarDokumen(page)
      expect(dokumen, 'lebar dokumen (tabel bergulir di dalam wadahnya)').toBeLessThanOrEqual(layar)
      await aksiDanIdentitasTerlihat(page, tabel)
    })
  }
})

test.describe('T-06 tabel Pengguna', () => {
  test('kata tidak dipatah, username dan waktu satu baris, kolom aksi selebar tombol Ubah', async ({ page, context }) => {
    await stubLis(context, 'ADMIN', { data: DATA_MASTER })
    await buka(page, '/users', 'Pengguna')
    const tabel = page.locator('main .n-data-table')
    await expect(tabel.locator('tbody tr')).toHaveCount(4)

    expect(await kataTerpatah(tabel), 'kata yang terbelah ke dua baris').toEqual([])
    expect(await barisSel(tabel.locator('tbody td:first-child')), 'username').toEqual([1, 1, 1, 1])
    expect(await barisSel(tabel.locator('tbody td:nth-child(6)')), 'terakhir masuk').toEqual([1, 1, 1, 1])
    for (const r of await ruangAksi(tabel)) {
      expect(r.sebaris).toBe(true)
      expect(r.sisa, 'ruang kosong di kolom aksi').toBeLessThanOrEqual(24)
    }
    const { dokumen, layar } = await lebarDokumen(page)
    expect(dokumen).toBeLessThanOrEqual(layar)
    await aksiDanIdentitasTerlihat(page, tabel)
  })

  test('ada akun terkunci: Ubah dan Buka kunci sebaris, kolom aksi melebar seperlunya', async ({ page, context }) => {
    await stubLis(context, 'ADMIN', { data: { ...DATA_MASTER, '/users': PENGGUNA_TERKUNCI } })
    await buka(page, '/users', 'Pengguna')
    const tabel = page.locator('main .n-data-table')
    await expect(tabel.getByRole('button', { name: 'Buka kunci' })).toBeVisible()
    const ruang = await ruangAksi(tabel)
    expect(ruang.every((r) => r.sebaris), 'tombol aksi sebaris').toBe(true)
    expect(Math.min(...ruang.map((r) => r.sisa)), 'baris terkunci: kolom pas dengan dua tombol').toBeLessThanOrEqual(24)
    expect(await kataTerpatah(tabel)).toEqual([])
  })
})
