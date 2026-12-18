import { expect, test, type Browser, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

// Satu skenario dari registrasi sampai cetak hasil. Tiap langkah memakai akun dengan peran yang sesuai.
// Akun dibuat oleh backend/scripts/siapkan_e2e.py dengan password awal yang wajib diganti saat masuk pertama.
const AWAL = 'awalan12345'
const BARU = 'Labuji-2026'
const GAMBAR = path.resolve(import.meta.dirname, '../../docs/images')
const BACKEND = path.resolve(import.meta.dirname, '../../backend')
const PORT_SYSMEX = process.env.E2E_PORT_SYSMEX ?? '5110'

// Simulator alat yang sama dengan yang dipakai teknisi di lapangan (lis alat simulasi).
function simulasiAlat(barcode: string) {
  execFileSync('uv', ['run', 'python', '-m', 'lis.cli', 'alat', 'simulasi', '--profil', 'sysmex-xn', '--port', PORT_SYSMEX,
    '--barcode', barcode], { cwd: BACKEND, stdio: 'pipe' })
}
const sudahGanti = new Set<string>()

async function masuk(browser: Browser, username: string): Promise<Page> {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  await p.goto('/masuk')
  await p.fill('input[name=username]', username)
  await p.fill('input[name=password]', sudahGanti.has(username) ? BARU : AWAL)
  await p.click('button[type=submit]')
  if (!sudahGanti.has(username)) {
    await p.waitForURL(/ganti-password/)
    const isian = p.locator('input[type=password]')
    await isian.nth(0).fill(AWAL)
    await isian.nth(1).fill(BARU)
    await isian.nth(2).fill(BARU)
    await p.click('button:has-text("Simpan password")')
    sudahGanti.add(username)
  }
  await p.waitForURL((u) => !/masuk|ganti-password/.test(u.pathname))
  return p
}

// Halaman panjang: perbesar viewport setinggi isi (sidebar sticky tidak ikut terpotong seperti pada fullPage).
async function foto(p: Page, nama: string, penuh = false) {
  const awal = p.viewportSize()!
  if (penuh) {
    const tinggi = await p.evaluate(() => document.documentElement.scrollHeight)
    await p.setViewportSize({ width: awal.width, height: Math.max(awal.height, tinggi) })
  }
  await p.screenshot({ path: `${GAMBAR}/web-${nama}.png` })
  if (penuh) await p.setViewportSize(awal)
}

test('alur lengkap: registrasi sampai cetak hasil', async ({ browser }) => {
  // 1. SAMPLING: pasien baru, order DL + GDS CITO
  const s = await masuk(browser, 'sampling1')
  await s.goto('/registrasi')
  await s.fill('input[placeholder="No. RM, NIK, atau nama pasien"]', 'Dewi Lestari')
  await s.click('button:has-text("Daftarkan pasien baru")')
  await s.locator('.n-form-item', { hasText: 'No. RM' }).locator('input').fill('078812')
  await s.locator('.n-form-item', { hasText: 'Tanggal lahir' }).locator('input').fill('21-04-1988')
  await s.keyboard.press('Enter')
  await s.locator('.n-form-item', { hasText: 'No. HP' }).locator('input').click()
  await s.click('button:has-text("Simpan pasien")')
  await s.locator('.katalog label', { hasText: 'Darah Lengkap' }).click()
  await s.locator('.katalog label', { hasText: 'Glukosa Sewaktu' }).click()
  await s.locator('.n-radio-button', { hasText: 'CITO' }).click()
  await s.locator('.n-form-item', { hasText: 'Dokter pengirim' }).locator('.n-base-selection').click()
  await s.locator('.n-base-select-option', { hasText: 'dr. Andi' }).click()
  await s.locator('.n-form-item', { hasText: 'Diagnosa klinis' }).locator('input').fill('Febris hari ke-4')
  await foto(s, 'registrasi', true)
  await s.click('button:has-text("Simpan order")')
  await s.waitForURL(/\/order\/\d+$/)
  const orderId = s.url().split('/').pop()!
  await expect(s.locator('.no-lab')).toBeVisible()
  await foto(s, 'order-detail', true)

  // Label: satu barcode per tabung
  await s.goto(`/cetak/label/${orderId}?cetak=0`)
  await expect(s.locator('svg.bc')).toHaveCount(2)
  await expect(s.locator('svg.bc rect').first()).toBeAttached()
  const barcode = (await s.evaluate(async (id) => {
    const r = await fetch(`/api/v1/cetak/label/${id}`)
    return (await r.json()).label.map((l: { barcode: string }) => l.barcode)
  }, orderId)) as string[]
  await s.screenshot({ path: `${GAMBAR}/web-label.png`, clip: { x: 0, y: 0, width: 420, height: 300 } })

  // Ambil kedua tabung
  await s.goto('/sampling')
  const kartu = s.locator('article.order', { hasText: 'Dewi Lestari' })
  await expect(kartu.locator('button:has-text("Sudah diambil")')).toHaveCount(2)
  await foto(s, 'sampling')
  for (let i = 0; i < 2; i++) {
    await kartu.locator('button:has-text("Sudah diambil")').first().click()
    await expect(kartu.locator('button:has-text("Sudah diambil")')).toHaveCount(1 - i)
  }

  // 2. ANALIS: terima tabung dengan scan
  const a = await masuk(browser, 'analis1')
  await a.goto('/penerimaan')
  await expect(a.locator('.scan input')).toBeFocused()
  for (const bc of barcode) {
    await a.keyboard.type(bc)
    await a.keyboard.press('Enter')
    await expect(a.locator('.status-besar')).toHaveText('Diterima')
  }
  await foto(a, 'penerimaan')

  // Isi hasil
  await a.goto('/hasil')
  await expect(a.locator('tbody tr', { hasText: 'Dewi Lestari' })).toBeVisible()
  await foto(a, 'hasil-daftar')
  await a.goto(`/hasil/order/${orderId}`)
  const nilai: Record<string, string> = { Hemoglobin: '12.4', Leukosit: '3,10', Hematokrit: '44.8', Trombosit: '18', 'Glukosa Sewaktu': '118' }
  for (const [nama, v] of Object.entries(nilai)) await a.fill(`[aria-label="Hasil ${nama}"]`, v)
  await a.click('#tombol-simpan')
  await expect(a.locator('.n-message', { hasText: '5 hasil disimpan' })).toBeVisible()
  await expect(a.locator('tr', { hasText: 'Trombosit' }).locator('.flag')).toHaveText('LL')
  await a.waitForTimeout(500) // biar animasi tombol selesai sebelum screenshot
  await foto(a, 'hasil-isi', true)

  // Pemisahan tugas: penginput tidak boleh memverifikasi hasilnya sendiri
  await a.click('button:has-text("Verifikasi")')
  await expect(a.locator('.n-message', { hasText: 'harus dilakukan orang lain' })).toBeVisible()
  // Nilai kritis dilaporkan oleh analis yang menelepon dokter
  await a.click('button:has-text("Lapor nilai kritis")')
  await a.fill('.n-dialog input[placeholder*="Nama dokter"]', 'dr. Andi (IGD)')
  // Laporan telepon tidak bisa disimpan sebelum penerima membacakan ulang nilainya
  await expect(a.locator('.n-dialog button:has-text("Simpan laporan")')).toBeDisabled()
  await a.click('.n-dialog .n-checkbox')
  await foto(a, 'lapor-kritis')
  await a.click('.n-dialog button:has-text("Simpan laporan")')
  await expect(a.locator('.n-message', { hasText: 'Laporan nilai kritis PLT disimpan' })).toBeVisible()

  // Analis kedua memverifikasi
  const v = await masuk(browser, 'analis2')
  await v.goto(`/hasil/order/${orderId}`)
  await v.click('button:has-text("Verifikasi")')
  await expect(v.locator('.n-message', { hasText: '5 hasil diverifikasi' })).toBeVisible()

  // 3. DOKTER_PK: validasi tertahan sampai QC hari ini diterima
  const d = await masuk(browser, 'drpk1')
  await d.goto('/hasil?tahap=validasi')
  await d.locator('tbody tr', { hasText: 'Dewi Lestari' }).click()
  await d.waitForURL(/\/hasil\/order\//)
  await d.click('button:has-text("Validasi")')
  await expect(d.locator('.n-message', { hasText: 'QC hari ini belum diinput' })).toBeVisible()

  // QC harian oleh analis: dua level kontrol HGB
  await v.goto('/qc')
  for (const [level, nilai] of [['L1', '6.25'], ['L2', '12.3']]) {
    await v.locator('button.material', { hasText: level }).click()
    await v.fill('input[aria-label="Nilai kontrol"]', nilai)
    await v.click('button:has-text("Simpan QC")')
    await expect(v.locator('.n-message', { hasText: 'QC diterima' }).last()).toBeVisible()
  }
  await foto(v, 'qc', true)

  await d.click('button:has-text("Validasi")')
  await expect(d.locator('.n-message', { hasText: '5 hasil divalidasi' })).toBeVisible()
  await expect(d.locator('.status-order')).toContainText('Selesai')
  await foto(d, 'validasi', true)

  // Cetak hasil
  await d.goto(`/cetak/hasil/${orderId}`)
  await expect(d.locator('.hasil tr', { hasText: 'Trombosit' })).toContainText('LL')
  await expect(d.locator('.validator')).toContainText('dr. Validator Uji, Sp.PK')
  await expect(d.locator('.keaslian img')).toBeVisible()
  await foto(d, 'cetak-hasil', true)
  const urlQr = await d.locator('.kode-dok').innerText()

  // Pemindai QR tanpa login: lembar asli dan berlaku
  const publik = await (await browser.newContext()).newPage()
  await publik.goto(urlQr)
  await expect(publik.locator('.status')).toContainText('Asli dan masih berlaku')
  await foto(publik, 'verifikasi-qr', true)

  // Koreksi setelah validasi: wajib disampaikan ke pengirim, QR lama dinyatakan direvisi
  await d.goto(`/hasil/order/${orderId}`)
  await d.locator('tr', { hasText: 'Hemoglobin' }).locator('button:has-text("Koreksi")').click()
  await d.locator('.isian-koreksi input').first().fill('12.6')
  await d.locator('.isian-koreksi textarea').fill('Salah ketik saat input')
  await d.click('.n-dialog button:has-text("Simpan koreksi")')
  await expect(d.locator('.n-message', { hasText: 'HGB dikoreksi' })).toBeVisible()
  await d.goto('/hasil?tahap=revisi')
  await expect(d.locator('.eskalasi')).toContainText('1 koreksi hasil belum disampaikan')
  await expect(d.locator('table.revisi tbody tr', { hasText: 'Hemoglobin' })).toBeVisible()
  await expect(d.locator('.n-tabs-tab--active')).toContainText('Revisi')
  await foto(d, 'revisi')
  await d.click('button:has-text("Catat tersampaikan")')
  await d.locator('.n-modal input').first().fill('dr. Andi (IGD)')
  await d.click('.n-modal button:has-text("Simpan")')
  await expect(d.locator('.n-message', { hasText: 'dicatat tersampaikan' })).toBeVisible()
  await publik.reload()
  await expect(publik.locator('.status')).toContainText('sudah direvisi')

  // Penyimpanan sampel setelah diperiksa
  await a.goto('/penyimpanan')
  await a.locator('.lokasi input').fill('Kulkas 2 / Rak B')
  for (const bc of barcode) {
    await a.locator('.scan input').fill(bc)
    await a.locator('.scan input').press('Enter')
    await expect(a.locator('.hasil-scan')).toContainText(bc)
  }
  await expect(a.getByText(`Tersimpan (${barcode.length})`)).toBeVisible()
  await foto(a, 'penyimpanan')

  // 4. ADMIN: audit log dengan rantai hash, tinjauan akun
  const adm = await masuk(browser, 'admin1')
  await adm.goto('/audit')
  await expect(adm.locator('.integritas')).toContainText('Rantai hash utuh')
  await foto(adm, 'audit')
  await adm.goto('/users')
  await expect(adm.locator('td', { hasText: 'drpk1' })).toBeVisible()
  await foto(adm, 'pengguna')

  // 5. ALAT: hasil darah lengkap dari Sysmex masuk tanpa diketik
  const order2 = await s.evaluate(async () => {
    const api = (u: string, body?: unknown) => fetch(`/api/v1${u}`, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'lis' }, body: JSON.stringify(body),
    }).then((r) => r.json())
    const [pasien] = await api('/pasien?q=078812')
    const tes = await api('/master/pemeriksaan')
    const dl = tes.find((t: { kode: string }) => t.kode === 'DL').id
    return api('/order', { pasien_id: pasien.id, test_ids: [dl] })
  }) as { id: number; spesimen: { barcode: string }[] }
  // Tabung harus discan di Penerimaan dulu; hasil alat untuk tabung yang belum diterima tidak disimpan.
  await a.goto('/penerimaan')
  await a.locator('.scan input').fill(order2.spesimen[0].barcode)
  await a.locator('.scan input').press('Enter')
  await expect(a.locator('.status-besar')).toHaveText('Diterima')
  simulasiAlat(order2.spesimen[0].barcode)
  await a.goto(`/hasil/order/${order2.id}`)
  await expect(a.locator('[aria-label="Hasil Hemoglobin"]')).toHaveValue('12.4')
  // Kolom flag hasil ini (td ke-3); kolom "sebelumnya" juga punya flag dari order pertama.
  await expect(a.locator('tr', { hasText: 'Trombosit' }).locator('td:nth-child(3) .flag')).toHaveText('LL')
  await a.goto('/alat')
  await expect(a.locator('article.alat', { hasText: 'Sysmex XN-350' })).toContainText('Menunggu alat')
  await expect(a.locator('.eskalasi')).toHaveCount(0)  // layanan hidup, belum ada pesan bermasalah
  await a.locator('.n-radio-button', { hasText: 'Semua pesan' }).click()
  await a.locator('tr.baris', { hasText: order2.spesimen[0].barcode }).click()
  await expect(a.locator('.tersimpan')).toContainText('HGB')
  await foto(a, 'alat', true)

  // Barcode yang tidak terdaftar: tidak disimpan, muncul untuk ditindaklanjuti
  simulasiAlat('2699999999-01')
  await a.reload()
  await expect(a.locator('.eskalasi')).toContainText('1 pesan dari alat perlu ditindaklanjuti')
  await a.locator('tr.baris', { hasText: '2699999999-01' }).click()
  await expect(a.locator('.rinci')).toContainText('tidak cocok dengan order mana pun')
  await foto(a, 'alat-tindakan', true)
  await a.fill('.aksi input', 'Sampel uji, bukan pasien')
  await a.click('button:has-text("Tandai sudah ditangani")')
  await expect(a.locator('.n-message', { hasText: 'ditangani' })).toBeVisible()

  // 6. INVENTORY: hasil Sysmex tadi memotong diluent otomatis, terlihat di kartu stok
  await a.goto('/inventory/ringkasan')
  await expect(a.getByText('Nilai pemakaian 6 bulan')).toBeVisible()
  await foto(a, 'inventory', true)
  await a.goto('/inventory/stok')
  await a.locator('tr', { hasText: 'Diluent hematologi' }).first().getByRole('button', { name: 'Kartu stok' }).click()
  const kartuStok = a.locator('.n-card', { hasText: 'Kartu stok' })
  await expect(kartuStok.locator('tr', { hasText: 'Pakai pasien' })).toContainText('Interface alat')
  await a.waitForTimeout(400)  // animasi modal selesai sebelum difoto
  await foto(a, 'inventory-kartu-stok')
})
