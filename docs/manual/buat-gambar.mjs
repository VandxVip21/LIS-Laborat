// Membuat screenshot bergaris dan berpanah untuk manual book dari aplikasi yang sungguhan berjalan.
// Pakai: jalankan API (8000), frontend (5180), dan layanan alat (lis alat jalankan), lalu
//   MANUAL_PASSWORD=... node docs/manual/buat-gambar.mjs
// Akun yang dipakai: sampling1, analis1, koord1, drpk, kasir1, admin1, gudang1 (password sama, dari MANUAL_PASSWORD).
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'

const { chromium } = await import(new URL('../../frontend/node_modules/playwright/index.mjs', import.meta.url).href)
const DIR = path.dirname(new URL(import.meta.url).pathname)
const OUT = path.join(DIR, 'gambar')
const BACKEND = path.resolve(DIR, '../../backend')
const BASE = process.env.MANUAL_BASE ?? 'http://127.0.0.1:5180'
const PASSWORD = process.env.MANUAL_PASSWORD
if (!PASSWORD) throw new Error('Isi MANUAL_PASSWORD')
mkdirSync(OUT, { recursive: true })

const MULAI = process.env.MANUAL_MULAI ?? '1' // '6' = mulai dari bagian pengaturan dan inventory
const browser = await chromium.launch({ channel: 'chrome' })
const peringatan = []

async function konteks() {
  return browser.newContext({ viewport: { width: 1360, height: 820 }, deviceScaleFactor: 1.5, locale: 'id-ID',
    timezoneId: 'Asia/Jakarta' })
}

async function masuk(username) {
  const p = await (await konteks()).newPage()
  await p.goto(`${BASE}/masuk`)
  await p.fill('input[name=username]', username)
  await p.fill('input[name=password]', PASSWORD)
  await p.click('button[type=submit]')
  await p.waitForURL((u) => !/masuk/.test(u.pathname))
  return p
}

// Kotak oranye + nomor + panah ke elemen. items: [{ loc, n, teks?, arah? ('kiri'|'kanan'|'atas'|'bawah') }]
async function tandai(p, nama, items) {
  const kotak = []
  for (const it of items) {
    const loc = it.loc.first()
    let b = null
    try { b = await loc.boundingBox({ timeout: 4000 }) } catch { b = null }
    if (!b) { peringatan.push(`${nama}: penanda ${it.n} tidak ditemukan`); continue }
    kotak.push({ x: b.x, y: b.y, w: b.width, h: b.height, n: it.n, teks: it.teks ?? '', arah: it.arah ?? 'kiri' })
  }
  await p.evaluate((kotak) => {
    document.getElementById('anotasi')?.remove()
    if (!document.getElementById('anotasi-gaya')) {
      const st = document.createElement('style'); st.id = 'anotasi-gaya'
      st.textContent = '.n-message-container{display:none!important}'
      document.head.appendChild(st)
    }
    const SIDEBAR = (document.querySelector('aside')?.getBoundingClientRect().right ?? 0) + 8
    const ns = 'http://www.w3.org/2000/svg'
    const W = document.documentElement.scrollWidth, H = document.documentElement.scrollHeight
    const svg = document.createElementNS(ns, 'svg')
    svg.id = 'anotasi'
    svg.setAttribute('width', W); svg.setAttribute('height', H)
    Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', zIndex: '2147483647', pointerEvents: 'none' })
    svg.innerHTML = '<defs><marker id="ujung" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#e8590c"/></marker></defs>'
    document.body.appendChild(svg)
    const el = (tag, attr) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v); svg.appendChild(e); return e }
    const jepit = (v, a, b) => Math.max(a, Math.min(b, v))
    const isi = []
    const jalan = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (jalan.nextNode()) {
      const t = jalan.currentNode
      if (!t.textContent.trim() || t.parentElement?.closest('aside, #anotasi, style, script')) continue
      const rg = document.createRange(); rg.selectNodeContents(t)
      for (const q of rg.getClientRects()) if (q.width > 0 && q.height > 0) isi.push({ x: q.x + scrollX, y: q.y + scrollY, w: q.width, h: q.height })
    }
    for (const e of document.querySelectorAll('button, input, textarea, .n-base-selection, .n-checkbox, svg:not(#anotasi), canvas, img')) {
      if (e.closest('aside, #anotasi')) continue
      const q = e.getBoundingClientRect()
      if (q.width > 0 && q.height > 0 && q.width * q.height < 400000) isi.push({ x: q.x + scrollX, y: q.y + scrollY, w: q.width, h: q.height })
    }
    const kena = (bag) => {
      let n = 0
      for (const r of bag) for (const o of isi) {
        const ix = Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x), iy = Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y)
        if (ix > 0 && iy > 0) n += ix * iy
      }
      return n
    }
    const terisi = kotak.map((k) => ({ x: k.x + scrollX - 6, y: k.y + scrollY - 6, w: k.w + 12, h: k.h + 12 }))
    // Kotak sasaran yang memuat sasaran saat ini (mis. panel besar) tidak dihitung sebagai halangan.
    let abaikan = []
    const tabrak = (r) => terisi.some((o) => !abaikan.includes(o) && r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y)
    for (const k of kotak) {
      const x = k.x + scrollX - 4, y = k.y + scrollY - 4, w = k.w + 8, h = k.h + 8
      abaikan = terisi.slice(0, kotak.length).filter((o, j) => j !== kotak.indexOf(k) && o.x <= x + 4 && o.y <= y + 4 && o.x + o.w >= x + w - 4 && o.y + o.h >= y + h - 4)
      el('rect', { x, y, width: w, height: h, rx: 7, fill: 'rgba(232,89,12,0.07)', stroke: '#e8590c', 'stroke-width': 3 })
      let lbl = null, lw = 0
      if (k.teks) {
        lbl = el('text', { 'font-size': 14, 'font-weight': 700, 'font-family': 'Lato, sans-serif', fill: '#1f2a2e' })
        lbl.textContent = k.teks
        lw = lbl.getComputedTextLength() + 16
      }
      // Cari posisi lencana + label yang muat di layar, tidak di sidebar, dan tidak menabrak penanda lain.
      const calon = (ar, jarak, geser = 0, kiriLabel = false) => {
        let cx, cy
        const gx = [x + Math.min(w / 2, 60), x + w / 2, x + w - 30][geser] ?? x + w / 2
        const gy = [y + h / 2, y + Math.min(h / 2, 30), y + h - 30][geser] ?? y + h / 2
        if (ar === 'kiri') { cx = x - jarak; cy = gy }
        else if (ar === 'kanan') { cx = x + w + jarak; cy = gy }
        else if (ar === 'atas') { cx = gx; cy = y - jarak + 14 }
        else { cx = gx; cy = y + h + jarak - 14 }
        const lx = ar === 'kiri' || (kiriLabel && ar !== 'kanan') ? cx - 22 - lw : cx + 22, ly = cy - 12
        const bagian = [{ x: cx - 18, y: cy - 18, w: 36, h: 36 }, ...(lw ? [{ x: lx - 2, y: ly - 2, w: lw + 4, h: 28 }] : [])]
        const muat = bagian.every((r) => r.x >= SIDEBAR && r.x + r.w <= W - 4 && r.y >= 2 && r.y + r.h <= H - 2)
        const ok = muat && !bagian.some(tabrak)
        // Menabrak penanda lain masih boleh sebagai pilihan terakhir, tapi dengan denda besar.
        // Garis panah yang mencoret teks di luar sasaran juga didenda.
        let coret = 0
        if (muat) {
          const tx = jepit(cx, x, x + w), ty = jepit(cy, y, y + h), pj = Math.hypot(tx - cx, ty - cy)
          for (let t = 18; t < pj - 4; t += 6) {
            const px = cx + (tx - cx) * t / pj, py = cy + (ty - cy) * t / pj
            if (isi.some((o) => px > o.x && px < o.x + o.w && py > o.y && py < o.y + o.h
              && !(o.x >= x && o.y >= y && o.x + o.w <= x + w && o.y + o.h <= y + h))) coret++
          }
        }
        return { ar, cx, cy, lx, ly, bagian, ok: muat, skor: muat ? kena(bagian) + coret * 150 + (ok ? 0 : 1e6) : Infinity }
      }
      const urutan = [...new Set([k.arah, 'kanan', 'atas', 'bawah', 'kiri'])]
      // Pilih posisi sah yang paling sedikit menutupi isi halaman; seri: arah pilihan dan jarak terdekat.
      let pos = null, terbaik = Infinity
      ;[62, 96, 140, 190].forEach((jarak, ji) => urutan.forEach((ar, ai) => [0, 1, 2].forEach((gs) => [false, true].forEach((kl) => {
        const c = calon(ar, jarak, gs, kl)
        if (!c.ok) return
        const nilai = c.skor + ji * 120 + ai * 60 + gs * 40 + (kl ? 30 : 0)
        if (nilai < terbaik) { terbaik = nilai; pos = c }
      }))))
      if (!pos) { pos = calon(k.arah, 62); pos.cx = jepit(pos.cx, 20, W - 20); pos.cy = jepit(pos.cy, 20, H - 20); pos.lx = jepit(pos.lx, 4, W - lw - 4) }
      terisi.push(...pos.bagian)
      const { cx, cy } = pos
      const tx = jepit(cx, x, x + w), ty = jepit(cy, y, y + h)
      const dx = tx - cx, dy = ty - cy, d = Math.hypot(dx, dy) || 1
      el('line', { x1: cx + dx / d * 17, y1: cy + dy / d * 17, x2: tx - dx / d * 3, y2: ty - dy / d * 3, stroke: '#e8590c',
        'stroke-width': 3, 'marker-end': 'url(#ujung)' })
      el('circle', { cx, cy, r: 16, fill: '#e8590c', stroke: '#fff', 'stroke-width': 2.5 })
      const t = el('text', { x: cx, y: cy + 6, 'text-anchor': 'middle', fill: '#fff', 'font-size': 17, 'font-weight': 800,
        'font-family': 'Lato, sans-serif' })
      t.textContent = String(k.n)
      if (lbl) {
        const bg = el('rect', { x: pos.lx, y: pos.ly, width: lw, height: 24, rx: 5, fill: '#fff', stroke: '#e8590c', 'stroke-width': 1.5 })
        svg.insertBefore(bg, lbl)
        lbl.setAttribute('x', pos.lx + 8); lbl.setAttribute('y', pos.ly + 17)
        svg.appendChild(lbl)
      }
    }
  }, kotak)
}

// Ambil gambar. penuh: tinggi viewport mengikuti isi (sidebar sticky ikut utuh).
async function ambil(p, nama, items = [], { penuh = false, klip = null, tunggu = 400 } = {}) {
  await p.waitForTimeout(tunggu)
  const awal = p.viewportSize()
  if (penuh) {
    const tinggi = await p.evaluate(() => document.documentElement.scrollHeight)
    await p.setViewportSize({ width: awal.width, height: Math.max(awal.height, Math.min(tinggi, 3200)) })
    await p.waitForTimeout(250)
  }
  await tandai(p, nama, items)
  await p.screenshot({ path: `${OUT}/${nama}.jpg`, type: 'jpeg', quality: 84, ...(klip ? { clip: klip } : {}) })
  await p.evaluate(() => document.getElementById('anotasi')?.remove())
  if (penuh) await p.setViewportSize(awal)
  console.log('gambar', nama)
}

const pesan = (p, teks) => p.locator('.n-message', { hasText: teks }).last().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {
  peringatan.push(`pesan "${teks}" tidak muncul`)
})

function simulasiAlat(barcode) {
  execFileSync('uv', ['run', 'python', '-m', 'lis.cli', 'alat', 'simulasi', '--profil', 'sysmex-xn', '--port', '5100',
    '--barcode', barcode], { cwd: BACKEND, stdio: 'pipe' })
}

// ------------------------------------------------------------------ 1. Masuk
{
  const p = await (await konteks()).newPage()
  await p.goto(`${BASE}/masuk`)
  await p.fill('input[name=username]', 'sampling1')
  await p.evaluate(() => document.querySelector('.info')?.remove())
  await ambil(p, '01-masuk', [
    { loc: p.locator('input[name=username]'), n: 1, teks: 'Username', arah: 'kiri' },
    { loc: p.locator('input[name=password]'), n: 2, teks: 'Password', arah: 'kiri' },
    { loc: p.locator('button[type=submit]'), n: 3, teks: 'Klik Masuk', arah: 'kiri' },
  ])
  await p.context().close()
}

let k
if (MULAI === '1') {
// ------------------------------------------------------------------ 2. Registrasi (petugas sampling)
const s = await masuk('sampling1')
const NAMA = 'Rahma Putri'
const RM = '08' + String(Date.now()).slice(-4)
await s.goto(`${BASE}/registrasi`)
await s.fill('input[placeholder="No. RM, NIK, atau nama pasien"]', NAMA)
await s.waitForTimeout(800)
await ambil(s, '02-registrasi-cari', [
  { loc: s.locator('input[placeholder="No. RM, NIK, atau nama pasien"]'), n: 1, teks: 'Ketik No. RM / NIK / nama', arah: 'bawah' },
  { loc: s.locator('button:has-text("Daftarkan pasien baru")'), n: 2, teks: 'Pasien belum ada? Daftarkan', arah: 'kanan' },
])
await s.click('button:has-text("Daftarkan pasien baru")')
await s.locator('.n-form-item', { hasText: 'No. RM' }).locator('input').fill(RM)
await s.locator('.n-form-item', { hasText: 'Tanggal lahir' }).locator('input').fill('12-08-1990')
await s.keyboard.press('Enter')
await s.locator('.n-form-item', { hasText: 'No. HP' }).locator('input').click()
await ambil(s, '03-registrasi-pasien-baru', [
  { loc: s.locator('.n-form-item', { hasText: 'No. RM' }).locator('input'), n: 1, teks: 'No. RM dari SIMRS', arah: 'kanan' },
  { loc: s.locator('.n-form-item', { hasText: 'Tanggal lahir' }).locator('input'), n: 2, teks: 'Tanggal lahir (untuk nilai rujukan)', arah: 'kanan' },
  { loc: s.locator('button:has-text("Simpan pasien")'), n: 3, teks: 'Simpan pasien', arah: 'bawah' },
], { penuh: true })
await s.click('button:has-text("Simpan pasien")')
// Nama + tanggal lahir yang sama sudah terdaftar: sistem menahan pendaftaran dan menawarkan data yang ada.
if (await s.locator('.mirip').waitFor({ timeout: 4000 }).then(() => true, () => false)) {
  await ambil(s, '03b-pasien-mirip', [
    { loc: s.locator('.mirip p').first(), n: 1, teks: 'Pasien serupa sudah ada', arah: 'kanan' },
    { loc: s.locator('.mirip button:has-text("Pakai pasien ini")'), n: 2, teks: 'Pakai data yang sudah ada', arah: 'kiri' },
    { loc: s.locator('.mirip button:has-text("Orang lain")'), n: 3, teks: 'Hanya bila memang orang lain', arah: 'kanan' },
  ], { penuh: true })
  await s.locator('.mirip button:has-text("Pakai pasien ini")').first().click()
} else peringatan.push('03b-pasien-mirip: peringatan pasien mirip tidak muncul')
await s.locator('.katalog label', { hasText: 'Darah Lengkap' }).first().waitFor()
await s.locator('.katalog label', { hasText: 'Darah Lengkap' }).click()
await s.locator('.katalog label', { hasText: 'Glukosa Sewaktu' }).click()
await s.locator('.n-radio-button', { hasText: 'CITO' }).click()
await s.locator('.n-form-item', { hasText: 'Dokter pengirim' }).locator('.n-base-selection').click()
await s.locator('.n-base-select-option', { hasText: 'dr. Andi' }).click()
await s.locator('.n-form-item', { hasText: 'Diagnosa klinis' }).locator('input').fill('Demam hari ke-3, curiga DBD')
await ambil(s, '04-registrasi-order', [
  { loc: s.locator('.katalog label', { hasText: 'Darah Lengkap' }), n: 1, teks: 'Centang pemeriksaan', arah: 'atas' },
  { loc: s.locator('.n-radio-button', { hasText: 'CITO' }), n: 2, teks: 'Prioritas', arah: 'kanan' },
  { loc: s.locator('.n-form-item', { hasText: 'Dokter pengirim' }).locator('.n-base-selection'), n: 3, teks: 'Dokter pengirim', arah: 'kanan' },
  { loc: s.locator('.n-form-item', { hasText: 'Diagnosa klinis' }).locator('input'), n: 4, teks: 'Diagnosa klinis', arah: 'kanan' },
  { loc: s.locator('button:has-text("Simpan order")'), n: 5, teks: 'Simpan order', arah: 'kiri' },
], { penuh: true })
await s.click('button:has-text("Simpan order")')
await s.waitForURL(/\/order\/\d+$/)
const orderId = s.url().split('/').pop()
await s.locator('.no-lab').waitFor()
const NOLAB = (await s.locator('.no-lab').innerText()).trim().split(/\s+/)[0]
await ambil(s, '05-order-detail', [
  { loc: s.locator('.no-lab'), n: 1, teks: 'Nomor lab', arah: 'kanan' },
  { loc: s.locator('table', { hasText: 'Barcode' }).or(s.locator('table').first()), n: 2, teks: 'Tabung yang harus diambil', arah: 'atas' },
  { loc: s.getByRole('button', { name: /Cetak label/ }), n: 3, teks: 'Cetak label', arah: 'kiri' },
], { penuh: true })

const barcode = await s.evaluate(async (id) => {
  const r = await fetch(`/api/v1/cetak/label/${id}`)
  return (await r.json()).label.map((l) => l.barcode)
}, orderId)
await s.goto(`${BASE}/cetak/label/${orderId}?cetak=0`)
await s.locator('svg.bc').first().waitFor()
await ambil(s, '06-label', [{ loc: s.locator('svg.bc').first(), n: 1, teks: 'Barcode tabung', arah: 'kanan' }],
  { klip: { x: 0, y: 0, width: 700, height: 330 } })

await s.goto(`${BASE}/sampling`)
const kartu = s.locator('article.order', { hasText: NOLAB })
await kartu.waitFor()
await ambil(s, '07-sampling', [
  { loc: kartu.locator('button:has-text("Sudah diambil")'), n: 1, teks: 'Klik setelah darah diambil', arah: 'kiri' },
  { loc: kartu.locator('button:has-text("Cetak label")'), n: 2, teks: 'Cetak ulang label', arah: 'bawah' },
  { loc: kartu.locator('.cito'), n: 3, teks: 'CITO didahulukan', arah: 'atas' },
])
for (let i = 0; i < barcode.length; i++) {
  await kartu.locator('button:has-text("Sudah diambil")').first().click()
  await s.waitForTimeout(600)
}

// ------------------------------------------------------------------ 3. Penerimaan, QC, alat, hasil (analis)
const a = await masuk('analis1')
await a.goto(`${BASE}/penerimaan`)
await a.waitForTimeout(500)
await a.locator('.scan input').fill(barcode[0])
await a.locator('.scan input').press('Enter')
await a.locator('.status-besar').waitFor()
await ambil(a, '08-penerimaan', [
  { loc: a.locator('.scan input'), n: 1, teks: 'Scan barcode tabung di sini', arah: 'atas' },
  { loc: a.locator('.status-besar'), n: 2, teks: 'Hasil scan', arah: 'kanan' },
  { loc: a.locator('button:has-text("Tolak tabung ini")'), n: 3, teks: 'Tolak bila hemolisis, dll.', arah: 'kanan' },
])
await a.click('button:has-text("Tolak tabung ini")')
await a.waitForTimeout(500)
await ambil(a, '09-penerimaan-tolak', [
  { loc: a.locator('.n-dialog .n-base-selection'), n: 1, teks: 'Pilih alasan penolakan', arah: 'kiri' },
  { loc: a.locator('.n-dialog button:has-text("Tolak")').last(), n: 2, teks: 'Tolak', arah: 'kanan' },
  { loc: a.locator('.n-dialog button:has-text("Batal")'), n: 3, teks: 'Batal', arah: 'bawah' },
])
await a.locator('.n-dialog button:has-text("Batal")').click()
await a.goto(`${BASE}/penerimaan`)
await a.waitForTimeout(500)
for (const bc of barcode.slice(1)) {
  await a.locator('.scan input').fill(bc)
  await a.locator('.scan input').press('Enter')
  await a.waitForTimeout(700)
}

// QC harian
await a.goto(`${BASE}/qc`)
await a.locator('button.material').first().waitFor()
await a.locator('button.material', { hasText: 'L1' }).first().click()
await a.fill('input[aria-label="Nilai kontrol"]', '6.25')
await ambil(a, '10-qc-input', [
  { loc: a.locator('button.material', { hasText: 'L1' }).first(), n: 1, teks: 'Pilih bahan kontrol', arah: 'kanan' },
  { loc: a.locator('input[aria-label="Nilai kontrol"]'), n: 2, teks: 'Ketik nilai kontrol', arah: 'kiri' },
  { loc: a.locator('button:has-text("Simpan QC")'), n: 3, teks: 'Simpan', arah: 'bawah' },
], { penuh: true })
await a.click('button:has-text("Simpan QC")')
await pesan(a, 'QC')
await a.locator('button.material', { hasText: 'L2' }).first().click()
await a.fill('input[aria-label="Nilai kontrol"]', '12.3')
await a.click('button:has-text("Simpan QC")')
await pesan(a, 'QC')
await a.waitForTimeout(800)
await ambil(a, '11-qc-grafik', [
  { loc: a.locator('figure.lj'), n: 1, teks: 'Grafik Levey-Jennings', arah: 'atas' },
  { loc: a.locator('table td', { hasText: 'Diterima' }).first(), n: 2, teks: 'Status aturan Westgard', arah: 'bawah' },
], { penuh: true })

// Hasil masuk dari alat
const edta = barcode.find((b) => b.endsWith('-01')) ?? barcode[0]
simulasiAlat(edta)
await a.goto(`${BASE}/alat`)
await a.locator('.n-radio-button', { hasText: 'Semua pesan' }).click()
await a.locator('tr.baris').first().waitFor()
await a.locator('tr.baris', { hasText: edta }).first().click()
await a.waitForTimeout(500)
await ambil(a, '12-alat', [
  { loc: a.locator('.kartu-alat').first(), n: 1, teks: 'Status koneksi alat', arah: 'bawah' },
  { loc: a.locator('tr.baris', { hasText: edta }).first(), n: 2, teks: 'Pesan dari alat', arah: 'kiri' },
  { loc: a.locator('.tersimpan'), n: 3, teks: 'Parameter yang tersimpan', arah: 'kiri' },
], { penuh: true })
simulasiAlat('2699999999-01')
await a.reload()
await a.locator('.n-radio-button', { hasText: 'Perlu tindakan' }).click().catch(() => {})
await a.locator('.eskalasi').waitFor({ timeout: 8000 }).catch(() => {})
await a.locator('tr.baris', { hasText: '2699999999-01' }).first().click()
await a.waitForTimeout(400)
await a.fill('.aksi input', 'Sampel kontrol teknisi, bukan pasien')
await ambil(a, '13-alat-tindakan', [
  { loc: a.locator('.eskalasi'), n: 1, teks: 'Pesan perlu ditindaklanjuti', arah: 'bawah' },
  { loc: a.locator('.rinci, .isi-rinci').first(), n: 2, teks: 'Alasan tidak tersimpan', arah: 'kiri' },
  { loc: a.locator('.aksi input'), n: 3, teks: 'Tulis tindakan', arah: 'kiri' },
  { loc: a.locator('button:has-text("Tandai sudah ditangani")'), n: 4, teks: 'Tandai ditangani', arah: 'bawah' },
], { penuh: true })
await a.click('button:has-text("Tandai sudah ditangani")')

// Daftar kerja dan isi hasil
await a.goto(`${BASE}/hasil`)
await a.locator('tbody tr', { hasText: NOLAB }).first().waitFor()
await ambil(a, '14-hasil-daftar', [
  { loc: a.locator('.n-tabs-nav, .n-tabs-wrapper').first(), n: 1, teks: 'Tahap: isi, verifikasi, validasi, revisi', arah: 'bawah' },
  { loc: a.locator('tbody tr', { hasText: NOLAB }).first(), n: 2, teks: 'Klik order untuk membuka', arah: 'atas' },
])
await a.goto(`${BASE}/hasil/order/${orderId}`)
await a.locator('[aria-label="Hasil Glukosa Sewaktu"]').waitFor()
await a.fill('[aria-label="Hasil Glukosa Sewaktu"]', '118')
await ambil(a, '15-hasil-isi', [
  { loc: a.locator('tr', { hasText: 'Hemoglobin' }).first(), n: 1, teks: 'Hasil dari alat (otomatis)', arah: 'kanan' },
  { loc: a.locator('[aria-label="Hasil Glukosa Sewaktu"]'), n: 2, teks: 'Ketik hasil manual', arah: 'kanan' },
  { loc: a.locator('tr', { hasText: 'Trombosit' }).locator('.flag').first(), n: 3, teks: 'Flag kritis', arah: 'kanan' },
  { loc: a.locator('#tombol-simpan'), n: 4, teks: 'Simpan', arah: 'kiri' },
], { penuh: true })
await a.click('#tombol-simpan')
await pesan(a, 'disimpan')
await a.click('button:has-text("Lapor nilai kritis")')
await a.fill('.n-dialog input[placeholder*="Nama dokter"]', 'dr. Andi (IGD)')
await a.locator('.n-dialog .n-checkbox').first().click() // read back wajib untuk laporan telepon
await a.waitForTimeout(400)
await ambil(a, '16-lapor-kritis', [
  { loc: a.locator('.n-dialog input[placeholder*="Nama dokter"]'), n: 1, teks: 'Siapa yang menerima', arah: 'kiri' },
  { loc: a.locator('.n-dialog .n-base-selection').first(), n: 2, teks: 'Telepon / WA / langsung', arah: 'kanan' },
  { loc: a.locator('.n-dialog .n-checkbox').first(), n: 3, teks: 'Dibacakan ulang', arah: 'kiri' },
  { loc: a.locator('.n-dialog button:has-text("Simpan laporan")'), n: 4, teks: 'Simpan laporan', arah: 'bawah' },
])
await a.click('.n-dialog button:has-text("Simpan laporan")')
await pesan(a, 'nilai kritis')

// Verifikasi oleh analis lain (koordinator lab memegang akses analis)
k = await masuk('koord1')
await k.goto(`${BASE}/hasil/order/${orderId}`)
await k.locator('button:has-text("Verifikasi")').waitFor()
await ambil(k, '17-verifikasi', [
  { loc: k.locator('th', { hasText: 'Status' }).first(), n: 1, teks: 'Status tiap hasil', arah: 'atas' },
  { loc: k.locator('button:has-text("Verifikasi")').first(), n: 2, teks: 'Verifikasi (orang lain)', arah: 'kiri' },
], { penuh: true })
await k.click('button:has-text("Verifikasi")')
await pesan(k, 'diverifikasi')

// ------------------------------------------------------------------ 4. Validasi dan cetak (dokter Sp.PK)
const d = await masuk('drpk')
await d.goto(`${BASE}/hasil?tahap=validasi`)
await d.locator('tbody tr', { hasText: NOLAB }).first().waitFor()
await ambil(d, '18-validasi-daftar', [
  { loc: d.locator('.n-tabs-tab--active').first(), n: 1, teks: 'Tab Validasi', arah: 'bawah' },
  { loc: d.locator('tbody tr', { hasText: NOLAB }).first(), n: 2, teks: 'Order menunggu validasi', arah: 'atas' },
])
await d.locator('tbody tr', { hasText: NOLAB }).first().click()
await d.waitForURL(/\/hasil\/order\//)
await d.locator('button:has-text("Validasi")').waitFor()
await ambil(d, '19-validasi', [
  { loc: d.locator('button:has-text("Validasi")').first(), n: 1, teks: 'Validasi', arah: 'kiri' },
  { loc: d.locator('button:has-text("Kembalikan")').first(), n: 2, teks: 'Kembalikan ke analis', arah: 'kiri' },
  { loc: d.locator('th', { hasText: 'Sebelumnya' }).first(), n: 3, teks: 'Hasil sebelumnya', arah: 'atas' },
], { penuh: true })
await d.click('button:has-text("Validasi")')
await pesan(d, 'divalidasi')
await d.waitForTimeout(600)
await ambil(d, '20-selesai', [
  { loc: d.locator('.status-order'), n: 1, teks: 'Order selesai', arah: 'bawah' },
  { loc: d.locator('button:has-text("Cetak hasil")'), n: 2, teks: 'Cetak hasil', arah: 'kiri' },
])
await d.goto(`${BASE}/cetak/hasil/${orderId}`)
await d.locator('.keaslian img').waitFor()
await ambil(d, '21-cetak-hasil', [
  { loc: d.locator('.hasil tr', { hasText: 'Trombosit' }).first(), n: 1, teks: 'Flag di luar rujukan', arah: 'kanan' },
  { loc: d.locator('.validator'), n: 2, teks: 'Dokter validator', arah: 'kiri' },
  { loc: d.locator('.keaslian img'), n: 3, teks: 'QR keaslian', arah: 'kanan' },
], { penuh: true })
const urlQr = await d.locator('.kode-dok').innerText()
{
  const publik = await (await konteks()).newPage()
  await publik.goto(urlQr.replace(/^https?:\/\/[^/]+/, BASE))
  await publik.locator('.status').waitFor()
  await ambil(publik, '22-verifikasi-qr', [{ loc: publik.locator('.status'), n: 1, teks: 'Lembar asli', arah: 'bawah' }], { penuh: true })
  // Koreksi setelah validasi
  await d.goto(`${BASE}/hasil/order/${orderId}`)
  await d.locator('tr', { hasText: 'Hemoglobin' }).locator('button:has-text("Koreksi")').click()
  await d.locator('.isian-koreksi input').first().fill('12.6')
  await d.locator('.isian-koreksi textarea').fill('Salah ketik saat input')
  await ambil(d, '23-koreksi', [
    { loc: d.locator('.isian-koreksi input').first(), n: 1, teks: 'Nilai baru', arah: 'kiri' },
    { loc: d.locator('.isian-koreksi textarea'), n: 2, teks: 'Alasan koreksi', arah: 'kiri' },
    { loc: d.locator('.n-dialog button:has-text("Simpan koreksi")'), n: 3, teks: 'Simpan koreksi', arah: 'bawah' },
  ])
  await d.click('.n-dialog button:has-text("Simpan koreksi")')
  await pesan(d, 'dikoreksi')
  await d.goto(`${BASE}/hasil?tahap=revisi`)
  await d.locator('table.revisi tbody tr').first().waitFor()
  await ambil(d, '24-revisi', [
    { loc: d.locator('.eskalasi'), n: 1, teks: 'Koreksi belum disampaikan', arah: 'bawah' },
    { loc: d.locator('table.revisi tbody tr').first(), n: 2, teks: 'Nilai lama dan baru', arah: 'atas' },
    { loc: d.locator('button:has-text("Catat tersampaikan")').first(), n: 3, teks: 'Catat setelah disampaikan', arah: 'kiri' },
  ])
  await d.click('button:has-text("Catat tersampaikan")')
  await d.locator('.n-modal input').first().fill('dr. Andi (IGD)')
  await d.click('.n-modal button:has-text("Simpan")')
  await pesan(d, 'tersampaikan')
  await publik.reload()
  await publik.locator('.status').waitFor()
  await ambil(publik, '25-verifikasi-qr-revisi', [{ loc: publik.locator('.status'), n: 1, teks: 'Lembar lama sudah direvisi', arah: 'bawah' }])
  await publik.context().close()
}

// ------------------------------------------------------------------ 5. Penyimpanan sampel dan daftar order
await a.goto(`${BASE}/penyimpanan`)
await a.locator('.lokasi input').fill('Kulkas 2 / Rak B')
for (const bc of barcode) {
  await a.locator('.scan input').fill(bc)
  await a.locator('.scan input').press('Enter')
  await a.waitForTimeout(700)
}
await ambil(a, '26-penyimpanan', [
  { loc: a.locator('.lokasi input'), n: 1, teks: 'Lokasi simpan', arah: 'bawah' },
  { loc: a.locator('.scan input'), n: 2, teks: 'Scan tabung', arah: 'bawah' },
  { loc: a.locator('.hasil-scan').first(), n: 3, teks: 'Tabung tersimpan', arah: 'atas' },
])

// QC ditolak: tampilkan hasil pasien sejak QC terakhir yang lulus, lalu ulangi QC sampai diterima.
await a.goto(`${BASE}/qc`)
await a.locator('button.material', { hasText: 'L1' }).first().click()
await a.fill('input[aria-label="Nilai kontrol"]', '7.10')
await a.click('button:has-text("Simpan QC")')
await a.locator('.n-modal table').first().waitFor({ timeout: 8000 }).catch(() => peringatan.push('11b: modal hasil pasien tidak muncul'))
await a.waitForTimeout(500)
await ambil(a, '11b-qc-terdampak', [
  { loc: a.locator('.n-modal .n-card-header'), n: 1, teks: 'Muncul otomatis saat QC ditolak', arah: 'bawah' },
  { loc: a.locator('.n-modal tbody tr').first(), n: 2, teks: 'Hasil pasien yang perlu ditinjau', arah: 'atas' },
  { loc: a.locator('.n-modal tbody tr a').first(), n: 3, teks: 'Buka order', arah: 'bawah' },
])
await a.locator('.n-modal .n-base-close').first().click()
await a.locator('.n-modal').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
await a.waitForTimeout(800)
// Nilai ulangan di bawah rerata (dan L2 di atas rerata) supaya data dev yang dipakai berulang tidak memicu aturan 10x.
await a.fill('input[aria-label="Nilai kontrol"]', '6.15')
await a.fill('input[placeholder="mis. Kalibrasi ulang, kontrol diulang"]', 'Kontrol baru dibuka, diulang')
await a.click('button:has-text("Simpan QC")')
await pesan(a, 'QC diterima')
await a.locator('button.material', { hasText: 'L2' }).first().click()
await a.fill('input[aria-label="Nilai kontrol"]', '12.5')
await a.click('button:has-text("Simpan QC")')
await pesan(a, 'QC diterima')

const ks = await masuk('kasir1')
await ks.goto(`${BASE}/order/${orderId}`)
await ks.locator('.bayar').waitFor()
await ambil(ks, '27b-order-bayar', [
  { loc: ks.locator('.bayar p').first(), n: 1, teks: 'Status pembayaran', arah: 'atas' },
  { loc: ks.locator('.bayar button:has-text("Tandai lunas")'), n: 2, teks: 'Tandai lunas', arah: 'kanan' },
], { penuh: true })
await ks.click('.bayar button:has-text("Tandai lunas")')
await pesan(ks, 'lunas')
await ks.goto(`${BASE}/order`)
await ks.locator('tbody tr').first().waitFor()
await ambil(ks, '27-daftar-order', [
  { loc: ks.locator('input[placeholder="No. lab, No. RM, atau nama"]'), n: 1, teks: 'Cari order', arah: 'bawah' },
  { loc: ks.locator('.filter .n-base-selection').first(), n: 2, teks: 'Saring status', arah: 'bawah' },
  { loc: ks.locator('tbody tr', { hasText: NOLAB }).first(), n: 3, teks: 'Klik untuk detail dan cetak', arah: 'atas' },
  { loc: ks.locator('th', { hasText: 'Bayar' }).first(), n: 4, teks: 'Status lunas', arah: 'bawah' },
])

}
// ------------------------------------------------------------------ 6. Pengaturan (admin)
const ad = await masuk('admin1')
await ad.goto(`${BASE}/master/pemeriksaan`)
await ad.locator('tbody tr').first().waitFor()
await ambil(ad, '28-tampilan-utama', [
  { loc: ad.locator('aside, nav').first(), n: 1, teks: 'Menu dikelompokkan per tahap', arah: 'kanan' },
  { loc: ad.locator('[aria-label="Jenis master data"]'), n: 2, teks: 'Jenis master data', arah: 'bawah' },
  { loc: ad.getByRole('button', { name: /Tambah/ }).first(), n: 3, teks: 'Tambah data', arah: 'kiri' },
  { loc: ad.locator('input[placeholder="Cari kode atau nama"]'), n: 4, teks: 'Cari', arah: 'bawah' },
])
await ad.locator('tbody tr', { hasText: 'Glukosa Sewaktu' }).first().getByRole('button', { name: 'Ubah' }).click()
await ad.locator('.n-tabs-tab', { hasText: 'Nilai rujukan' }).click()
await ad.waitForTimeout(500)
await ambil(ad, '29-master-rujukan', [
  { loc: ad.locator('.n-tabs-tab', { hasText: 'Nilai rujukan' }), n: 1, teks: 'Tab nilai rujukan', arah: 'bawah' },
  { loc: ad.locator('.n-modal input[placeholder="12.0 - 15.0"], .n-modal table').first(), n: 2, teks: 'Rentang per jenis kelamin & umur', arah: 'kiri' },
  { loc: ad.locator('.n-modal button:has-text("Tambah baris")'), n: 3, teks: 'Tambah baris', arah: 'kanan' },
  { loc: ad.locator('.n-modal button:has-text("Simpan")').last(), n: 4, teks: 'Simpan', arah: 'kiri' },
])
await ad.locator('.n-tabs-tab', { hasText: 'Data' }).first().click()
await ad.waitForTimeout(400)
await ambil(ad, '30-master-pemeriksaan-data', [
  { loc: ad.locator('.n-modal .n-form-item', { hasText: 'Batas' }).first(), n: 1, teks: 'Batas nilai mustahil', arah: 'kiri' },
  { loc: ad.locator('.n-modal .n-form-item', { hasText: 'Delta' }).first(), n: 2, teks: 'Delta check', arah: 'kiri' },
  { loc: ad.locator('.n-modal .n-form-item', { hasText: 'Tarif' }).first(), n: 3, teks: 'Tarif', arah: 'kiri' },
], { penuh: true })
await ad.keyboard.press('Escape')
await ad.goto(`${BASE}/master/alat`)
await ad.locator('tbody tr').first().waitFor()
await ad.locator('tbody tr', { hasText: 'Sysmex' }).first().getByRole('button', { name: 'Ubah' }).click()
await ad.waitForTimeout(400)
await ambil(ad, '31-master-alat', [
  { loc: ad.locator('.n-modal .n-form-item', { hasText: 'Koneksi' }).first(), n: 1, teks: 'Jenis koneksi', arah: 'kiri' },
  { loc: ad.locator('.n-modal .n-form-item', { hasText: 'Port' }).first(), n: 2, teks: 'Port / COM', arah: 'kiri' },
  { loc: ad.locator('.n-modal .n-form-item', { hasText: 'Profil' }).first(), n: 3, teks: 'Profil merek alat', arah: 'kiri' },
  { loc: ad.locator('.n-modal .n-form-item', { hasText: 'IP alat yang diizinkan' }).first(), n: 4, teks: 'Hanya IP alat ini yang boleh kirim', arah: 'kiri' },
], { penuh: true })
await ad.locator('.n-tabs-tab', { hasText: 'Mapping kode' }).click()
await ad.waitForTimeout(500)
await ambil(ad, '32-master-mapping', [
  { loc: ad.locator('.n-tabs-tab', { hasText: 'Mapping kode' }), n: 1, teks: 'Tab mapping', arah: 'bawah' },
  { loc: ad.locator('.n-modal table').first(), n: 2, teks: 'Kode alat -> pemeriksaan LIS', arah: 'kiri' },
  { loc: ad.locator('.n-modal button:has-text("Simpan")').last(), n: 3, teks: 'Simpan mapping', arah: 'kiri' },
], { penuh: true })
await ad.keyboard.press('Escape')

await ad.goto(`${BASE}/users`)
await ad.locator('tbody tr').first().waitFor()
await ambil(ad, '33-pengguna', [
  { loc: ad.locator('button:has-text("Tambah pengguna")'), n: 1, teks: 'Tambah pengguna', arah: 'kiri' },
  { loc: ad.locator('.saring').first(), n: 2, teks: 'Akun tidak aktif', arah: 'bawah' },
  { loc: ad.locator('tbody tr', { hasText: 'analis1' }).first(), n: 3, teks: 'Klik untuk ubah / reset', arah: 'atas' },
])
await ad.click('button:has-text("Tambah pengguna")')
await ad.waitForTimeout(500)
await ambil(ad, '34-pengguna-baru', [
  { loc: ad.locator('.n-modal .n-form-item', { hasText: 'Username' }).first(), n: 1, teks: 'Username', arah: 'kiri' },
  { loc: ad.locator('.n-modal .n-form-item', { hasText: 'Peran' }).first(), n: 2, teks: 'Peran = hak akses', arah: 'kiri' },
  { loc: ad.locator('.n-modal button:has-text("Simpan")').last(), n: 3, teks: 'Simpan', arah: 'kiri' },
])
await ad.keyboard.press('Escape')
await ad.goto(`${BASE}/pengaturan`)
await ad.locator('button:has-text("Simpan pengaturan")').waitFor()
await ambil(ad, '35-pengaturan', [
  { loc: ad.locator('.n-form-item', { hasText: 'Nama rumah sakit' }).locator('input'), n: 1, teks: 'Kop lembar hasil', arah: 'kanan' },
  { loc: ad.locator('.n-form-item', { hasText: 'Logo' }).first(), n: 2, teks: 'Logo', arah: 'kanan' },
  { loc: ad.locator('.n-form-item', { hasText: 'Ukuran label' }).first(), n: 3, teks: 'Ukuran label printer', arah: 'kanan' },
  { loc: ad.locator('h2', { hasText: 'Pengendalian' }), n: 4, teks: 'Aturan mutu dan keamanan', arah: 'kanan' },
  { loc: ad.locator('button:has-text("Simpan pengaturan")'), n: 5, teks: 'Simpan', arah: 'kanan' },
], { penuh: true })
await ad.goto(`${BASE}/audit`)
await ad.locator('tbody tr').first().waitFor()
await ambil(ad, '36-audit', [
  { loc: ad.locator('.filter').first(), n: 1, teks: 'Saring pengguna, aksi, tanggal', arah: 'bawah' },
  { loc: ad.locator('.integritas'), n: 2, teks: 'Cek rantai hash', arah: 'bawah' },
  { loc: ad.locator('tbody tr').first(), n: 3, teks: 'Siapa, kapan, apa', arah: 'atas' },
])
await ad.goto(`${BASE}/pasien-ganda`)
await ad.locator('.kelompok, .kosong').first().waitFor()
await ambil(ad, '37-pasien-ganda', [
  { loc: ad.locator('.kelompok table').first(), n: 1, teks: 'Data yang terlihat ganda', arah: 'atas' },
  { loc: ad.locator('.kelompok .n-radio').first(), n: 2, teks: 'Pilih data utama', arah: 'kanan' },
  { loc: ad.locator('.kelompok button:has-text("Gabungkan")').first(), n: 3, teks: 'Gabungkan', arah: 'kiri' },
], { penuh: true })
await ad.goto(`${BASE}/dashboard`)
await ad.locator('.angka').waitFor()
await ad.waitForTimeout(600)
await ambil(ad, '38-dashboard', [
  { loc: ad.locator('.angka'), n: 1, teks: 'Angka penting hari ini', arah: 'bawah' },
  { loc: ad.locator('.antrean'), n: 2, teks: 'Antrean tiap tahap', arah: 'kanan' },
  { loc: ad.locator('h2', { hasText: 'Alat lab' }), n: 3, teks: 'Status alat', arah: 'kiri' },
], { penuh: true })
await ad.goto(`${BASE}/laporan`)
await ad.locator('.saring button:has-text("Tampilkan")').click()
await ad.locator('.cetak table, .cetak p').first().waitFor()
await ad.waitForTimeout(600)
await ambil(ad, '39-laporan-tat', [
  { loc: ad.locator('.saring .n-date-picker').first(), n: 1, teks: 'Periode', arah: 'bawah' },
  { loc: ad.locator('.saring button:has-text("Tampilkan")'), n: 2, teks: 'Tampilkan', arah: 'bawah' },
  { loc: ad.locator('.cetak table').first(), n: 3, teks: 'Median, 90%, sesuai target', arah: 'atas' },
  { loc: ad.locator('.saring button:has-text("Cetak")'), n: 4, teks: 'Cetak / PDF', arah: 'kanan' },
], { penuh: true })
await ad.locator('.n-tabs-tab', { hasText: 'Laporan manajemen' }).click()
await ad.locator('h2', { hasText: 'Volume' }).waitFor()
await ad.waitForTimeout(600)
await ambil(ad, '39b-laporan-manajemen', [
  { loc: ad.locator('.cetak .angka'), n: 1, teks: 'Ringkasan periode', arah: 'bawah' },
  { loc: ad.locator('h2', { hasText: 'Volume' }), n: 2, teks: 'Volume per pemeriksaan', arah: 'kanan' },
], { penuh: true })

// ------------------------------------------------------------------ 7. Inventory
const kv = k ?? await masuk('koord1')
const tab = (nama) => kv.locator('.inv-tab button', { hasText: nama })
await kv.goto(`${BASE}/inventory/ringkasan`)
await kv.getByText('Nilai pemakaian 6 bulan').waitFor()
await ambil(kv, '40-inv-ringkasan', [
  { loc: kv.locator('.inv-tab'), n: 1, teks: 'Tab inventory', arah: 'bawah' },
  { loc: kv.locator('.inv button, .inv article, .inv .kpi').first(), n: 2, teks: 'Ringkasan peringatan', arah: 'bawah' },
  { loc: kv.locator('a[href="/inventory"], a[href^="/inventory"]').first(), n: 3, teks: 'Angka = jumlah peringatan', arah: 'kanan' },
  { loc: kv.locator('figure').last(), n: 4, teks: 'Nilai dipakai vs terbuang', arah: 'atas' },
], { penuh: true })
await kv.goto(`${BASE}/inventory/stok`)
await kv.getByRole('button', { name: 'Kartu stok' }).first().waitFor()
await ambil(kv, '41-inv-stok', [
  { loc: kv.getByText('Per batch', { exact: true }), n: 1, teks: 'Per batch / per barang', arah: 'bawah' },
  { loc: kv.locator('input[placeholder="Cari barang, lot, atau scan kode batch"]'), n: 2, teks: 'Cari atau scan', arah: 'bawah' },
  { loc: kv.getByRole('button', { name: 'Kartu stok' }).first(), n: 3, teks: 'Riwayat keluar-masuk', arah: 'kiri' },
  { loc: kv.getByRole('button', { name: 'Label' }).first(), n: 4, teks: 'Cetak label batch', arah: 'bawah' },
])
await kv.locator('tr', { hasText: 'Diluent hematologi' }).first().getByRole('button', { name: 'Kartu stok' }).click()
await kv.waitForTimeout(700)
await ambil(kv, '42-inv-kartu-stok', [
  { loc: kv.locator('.n-card tr', { hasText: 'Pakai pasien' }).first(), n: 1, teks: 'Dipotong otomatis dari hasil alat', arah: 'atas' },
])
await kv.keyboard.press('Escape')
await kv.goto(`${BASE}/inventory/buka-vial`)
await kv.waitForTimeout(800)
await ambil(kv, '43-inv-buka-vial', [
  { loc: kv.locator('.inv input').first(), n: 1, teks: 'Scan label batch', arah: 'bawah' },
  { loc: kv.locator('h2', { hasText: 'Buka vial' }).first(), n: 2, teks: 'Catat vial yang dibuka', arah: 'kanan' },
])
await kv.goto(`${BASE}/inventory/pemakaian`)
await kv.waitForTimeout(800)
await ambil(kv, '44-inv-pemakaian', [
  { loc: kv.locator('h2', { hasText: 'Kegiatan harian alat' }), n: 1, teks: 'Start-up / maintenance', arah: 'kanan' },
  { loc: kv.locator('h2', { hasText: 'Pemakaian manual' }), n: 2, teks: 'Pemakaian di luar otomatis', arah: 'kanan' },
  { loc: kv.locator('h2', { hasText: 'Pindah lokasi' }), n: 3, teks: 'Gudang -> lokasi kerja', arah: 'kanan' },
], { penuh: true })
await kv.goto(`${BASE}/inventory/suhu`)
await kv.waitForTimeout(800)
await ambil(kv, '45-inv-suhu', [
  { loc: kv.locator('.inv .n-date-picker').first(), n: 1, teks: 'Tanggal', arah: 'kanan' },
  { loc: kv.locator('button.sel', { hasText: 'Belum diisi' }).first(), n: 2, teks: 'Klik untuk mengisi suhu', arah: 'bawah' },
  { loc: kv.locator('button:has-text("Cetak rekap")'), n: 3, teks: 'Rekap bulanan', arah: 'kiri' },
], { penuh: true })
await kv.locator('button.sel').first().click()
await kv.locator('.n-modal input').first().waitFor({ timeout: 5000 }).catch(() => peringatan.push('modal suhu tidak terbuka'))
await kv.locator('.n-modal input').first().fill('4.5').catch(() => {})
await kv.waitForTimeout(300)
await ambil(kv, '46-inv-suhu-isi', [
  { loc: kv.locator('.n-modal input').first(), n: 1, teks: 'Suhu terbaca (°C)', arah: 'bawah' },
  { loc: kv.locator('.n-modal button:has-text("Simpan")'), n: 2, teks: 'Simpan', arah: 'bawah' },
])
await kv.locator('.n-modal button:has-text("Batal")').click().catch(() => {})
await kv.goto(`${BASE}/inventory/permintaan`)
await kv.waitForTimeout(900)
await ambil(kv, '47-inv-permintaan', [
  { loc: kv.locator('button:has-text("Buat permintaan dari saran")'), n: 1, teks: 'Dari saran pemesanan', arah: 'kiri' },
  { loc: kv.locator('button:has-text("Permintaan baru")'), n: 2, teks: 'Buat manual', arah: 'kiri' },
  { loc: kv.locator('h2', { hasText: 'Daftar permintaan' }), n: 3, teks: 'Status permintaan', arah: 'kanan' },
], { penuh: true })
const g = await masuk('gudang1')
await g.goto(`${BASE}/inventory/penerimaan`)
await g.locator('button:has-text("Penerimaan baru")').waitFor()
await g.click('button:has-text("Penerimaan baru")')
await g.waitForTimeout(700)
await ambil(g, '48-inv-penerimaan', [
  { loc: g.locator('.n-modal input[placeholder="Supplier"], .n-modal .n-base-selection').first(), n: 1, teks: 'Supplier', arah: 'kiri' },
  { loc: g.locator('.n-modal table').first(), n: 2, teks: 'Barang, lot, ED, jumlah, suhu, COA', arah: 'atas' },
  { loc: g.locator('.n-modal button:has-text("Simpan draf")'), n: 3, teks: 'Simpan draf, lalu Bukukan ke stok', arah: 'kiri' },
], { penuh: true })
await g.keyboard.press('Escape')
await kv.goto(`${BASE}/inventory/opname`)
await kv.waitForTimeout(800)
await ambil(kv, '49-inv-opname', [
  { loc: kv.locator('.inv .n-base-selection').first(), n: 1, teks: 'Pilih lokasi', arah: 'bawah' },
  { loc: kv.locator('button:has-text("Buat lembar hitung")'), n: 2, teks: 'Buat lembar hitung', arah: 'kanan' },
])
await kv.goto(`${BASE}/inventory/pemusnahan`)
await kv.waitForTimeout(800)
await ambil(kv, '50-inv-pemusnahan', [
  { loc: kv.locator('button:has-text("Buat berita acara")'), n: 1, teks: 'Buat berita acara', arah: 'kiri' },
  { loc: kv.getByRole('button', { name: 'Cetak' }).first(), n: 2, teks: 'Cetak berita acara', arah: 'kiri' },
])
await kv.goto(`${BASE}/inventory/laporan`)
await kv.waitForTimeout(800)
await ambil(kv, '51-inv-laporan', [
  { loc: kv.locator('.inv .n-base-selection').first(), n: 1, teks: 'Jenis laporan', arah: 'bawah' },
  { loc: kv.locator('button:has-text("Tampilkan")'), n: 2, teks: 'Tampilkan', arah: 'bawah' },
  { loc: kv.locator('button:has-text("Unduh Excel"), a:has-text("Unduh Excel")').first(), n: 3, teks: 'Excel', arah: 'bawah' },
  { loc: kv.locator('button:has-text("Cetak atau simpan PDF")'), n: 4, teks: 'PDF', arah: 'kanan' },
])
await kv.goto(`${BASE}/inventory/master`)
await kv.waitForTimeout(800)
await kv.getByText('Aturan pemakaian', { exact: true }).first().click().catch(() => {})
await kv.waitForTimeout(800)
await ambil(kv, '52-inv-aturan', [
  { loc: kv.getByText('Aturan pemakaian', { exact: true }).first(), n: 1, teks: 'Aturan pemakaian', arah: 'bawah' },
  { loc: kv.locator('.inv tbody tr').first(), n: 2, teks: 'Barang + basis + jumlah', arah: 'atas' },
  { loc: kv.locator('h2', { hasText: 'Uji aturan' }), n: 3, teks: 'Simulasi sebelum dipakai', arah: 'kanan' },
], { penuh: true })

await browser.close()
console.log(peringatan.length ? `\nPERINGATAN:\n${peringatan.join('\n')}` : '\nsemua penanda ditemukan')
