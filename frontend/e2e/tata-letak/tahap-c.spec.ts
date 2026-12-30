import {
  barisSel, buka, DATA_INVENTORY, DATA_QC, expect, kataTerpatah, lebarDokumen, PEMAKAIAN_TERTUNDA, QC_HASIL, stubLis, test,
} from './lis'

/**
 * Tahap C audit tata letak, server mock, peran ADMIN, data fiktif (lis.ts).
 * - T-07 QC harian: panel kanan tidak melebar, waktu riwayat satu baris, label aturan Westgard utuh di dalam grafik.
 * - T-08 Ringkasan inventory: tabel tidak keluar kolomnya, tanggal ED terlihat, pemakaian tertunda 5 terbaru + Lihat semua.
 */

test.describe('T-07 QC harian', () => {
  test('panel kanan tidak melebar, waktu riwayat satu baris, label aturan di dalam grafik', async ({ page, context }) => {
    await stubLis(context, 'ADMIN', { data: DATA_QC })
    await buka(page, '/qc', 'QC harian')
    const rinci = page.locator('.panel.rinci')
    await expect(rinci.locator('tbody tr')).toHaveCount(QC_HASIL.length)

    const { dokumen, layar } = await lebarDokumen(page)
    expect(dokumen, 'lebar dokumen').toBeLessThanOrEqual(layar)
    expect(await rinci.evaluate((e) => e.scrollWidth - e.clientWidth), 'isi panel kanan yang keluar dari panel (px)').toBeLessThanOrEqual(1)
    expect(await barisSel(rinci.locator('tbody td:first-child')), 'kolom Waktu').toEqual(QC_HASIL.map(() => 1))
    // Kolom kanan terlihat tanpa menggulir: tombol "Hasil pasien" di dalam panel, nama analis tidak dipecah kata per kata.
    const panel = (await rinci.boundingBox())!
    const tombol = (await rinci.getByRole('button', { name: 'Hasil pasien' }).first().boundingBox())!
    expect(tombol.x + tombol.width, 'tepi kanan tombol Hasil pasien').toBeLessThanOrEqual(panel.x + panel.width)
    expect(Math.max(...await barisSel(rinci.locator('tbody td:nth-child(6)'))), 'baris nama analis').toBeLessThanOrEqual(2)

    // Label aturan (1-3s) utuh di dalam SVG dan tidak menimpa tanggal sumbu-x.
    const salah = await rinci.locator('svg').evaluate((svg) => {
      const s = svg.getBoundingClientRect()
      const sumbuX = [...svg.querySelectorAll('text.label-sumbu')].map((t) => t.getBoundingClientRect()).filter((k) => k.top > s.top + s.height * 0.85)
      return [...svg.querySelectorAll('text.label-aturan')].flatMap((t) => {
        const k = t.getBoundingClientRect()
        const keluar = k.top < s.top - 0.5 || k.bottom > s.bottom + 0.5 || k.left < s.left - 0.5 || k.right > s.right + 0.5
        const tindih = sumbuX.some((a) => k.left < a.right && a.left < k.right && k.top < a.bottom && a.top < k.bottom)
        return keluar || tindih ? [`${t.textContent} (${keluar ? 'keluar grafik' : 'menimpa tanggal'})`] : []
      })
    })
    expect(salah, 'label aturan yang terpotong atau bertumpuk').toEqual([])
  })
})

test.describe('T-08 Ringkasan inventory', () => {
  test('tabel tidak keluar kolomnya, tanggal ED terlihat utuh', async ({ page, context }) => {
    await stubLis(context, 'ADMIN', { data: DATA_INVENTORY })
    await buka(page, '/inventory', 'Inventory lab')
    const ed = page.locator('.dua-kolom > section', { has: page.getByRole('heading', { name: /Mendekati kedaluwarsa/ }) })
    await expect(ed.locator('tbody tr')).toHaveCount(3)

    for (const kolom of await page.locator('.dua-kolom > section').all()) {
      expect(await kolom.evaluate((e) => e.scrollWidth - e.clientWidth), 'isi yang keluar dari kolom (px)').toBeLessThanOrEqual(1)
    }
    const tepi = (await ed.boundingBox())!
    for (const tgl of await ed.locator('tbody td:last-child .status').all()) {
      const b = (await tgl.boundingBox())!
      expect(b.x + b.width, 'tanggal ED terlihat tanpa menggulir').toBeLessThanOrEqual(tepi.x + tepi.width + 0.5)
    }
    // Nomor lot dan tanggal ED tidak terbelah (nama barang/lokasi boleh dilipat seperti teks biasa).
    expect(await barisSel(ed.locator('tbody .kode')), 'nomor lot').toEqual([1, 1, 1])
    expect(await barisSel(ed.locator('tbody td:last-child .status')), 'tanggal ED').toEqual([1, 1, 1])
    expect(await kataTerpatah(ed.locator('thead')), 'judul kolom').toEqual([])
    const { dokumen, layar } = await lebarDokumen(page)
    expect(dokumen).toBeLessThanOrEqual(layar)
  })

  test('pemakaian tertunda: 5 terbaru, lalu Lihat semua ke daftar lengkap di Stok', async ({ page, context }) => {
    await stubLis(context, 'ADMIN', { data: DATA_INVENTORY })
    await buka(page, '/inventory', 'Inventory lab')
    const tertunda = page.locator('.dua-kolom > section', { has: page.getByRole('heading', { name: 'Pemakaian tertunda', exact: true }) })
    const terbaru = PEMAKAIAN_TERTUNDA.slice(-5).reverse()
    await expect(tertunda.locator('tbody tr td:nth-child(3)')).toHaveText(terbaru.map((t) => `${t.qty} ${t.satuan}`))

    await tertunda.getByRole('button', { name: `Lihat semua (${PEMAKAIAN_TERTUNDA.length})` }).click()
    await expect(page).toHaveURL(/\/inventory\/stok$/)
    await expect(page.getByRole('heading', { name: `Pemakaian tertunda (${PEMAKAIAN_TERTUNDA.length})` })).toBeVisible()
  })
})
