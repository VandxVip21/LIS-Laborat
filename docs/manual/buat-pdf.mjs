// Menyusun Buku Manual LIS dari manual.html menjadi PDF A4.
// Jalankan: node docs/manual/buat-pdf.mjs
// Dua kali render: render pertama mencari halaman tiap bab (lewat pdftotext), render kedua mengisi nomor halaman di daftar isi.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = await import(new URL('../../frontend/node_modules/playwright/index.mjs', import.meta.url))
const DIR = fileURLToPath(new URL('.', import.meta.url))
const SUMBER = join(DIR, 'manual.html')
const HASIL = join(DIR, 'Manual-Book-LIS.pdf')

const kaki = `<div style="font-family: Lato, sans-serif; font-size: 8px; color: #7a8689; width: 100%; padding: 0 16mm;
  display: flex; justify-content: space-between;"><span>Buku Manual LIS</span>
  <span>Halaman <span class="pageNumber"></span> dari <span class="totalPages"></span></span></div>`

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
await page.goto('file://' + SUMBER)
await page.evaluate(() => document.fonts.ready)

// Bookmark PDF diambil dari teks tata letak judul; spasi biasa setelah nomor bab hilang di sana ("10Mengisi"),
// spasi tak-putus tidak.
await page.evaluate(() => document.querySelectorAll('.bab > h2 > .no').forEach((no) => {
  const t = no.nextSibling
  if (t?.nodeType === 3) t.textContent = '\u00a0' + t.textContent.trimStart()
}))

// Judul subbab dibungkus bersama paragraf pembuka dan gambar sesudahnya, supaya tidak tertinggal sendirian di bawah halaman.
await page.evaluate(() => document.querySelectorAll('h3').forEach((h) => {
  const ikut = []
  let x = h.nextElementSibling
  if (x?.tagName === 'P') { ikut.push(x); x = x.nextElementSibling }
  if (x?.tagName !== 'FIGURE') return
  ikut.push(x)
  const w = document.createElement('div'); w.className = 'satu'
  h.before(w); w.append(h, ...ikut)
}))

// Daftar isi dan penanda tak terlihat (teks putih 1pt) di setiap judul, supaya halamannya bisa dicari di PDF.
const entri = await page.evaluate(() => {
  const isi = document.getElementById('isi-daftar')
  const daftar = []
  document.querySelectorAll('.bagian-judul, section.bab').forEach((el, i) => {
    const token = `QQ${String(i).padStart(2, '0')}QQ`
    const tanda = document.createElement('span')
    tanda.textContent = token
    Object.assign(tanda.style, { color: '#fff', fontSize: '1pt', position: 'absolute' })
    if (el.classList.contains('bagian-judul')) {
      el.prepend(tanda)
      const d = document.createElement('div'); d.className = 'di-bagian'; d.textContent = el.dataset.bagian
      isi.appendChild(d)
      daftar.push({ token, el: d, bab: false })
    } else {
      const h2 = el.querySelector('h2')
      h2.appendChild(tanda)
      const b = document.createElement('div'); b.className = 'di-baris'
      b.innerHTML = `<span class="no"></span><span class="judul"></span><span class="hal"></span>`
      b.querySelector('.no').textContent = h2.querySelector('.no').textContent
      b.querySelector('.judul').textContent = [...h2.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()
      isi.appendChild(b)
      daftar.push({ token, el: b, bab: true })
    }
  })
  window.__entri = daftar
  return daftar.map((d) => d.token)
})

const opsi = { format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
  footerTemplate: kaki, preferCSSPageSize: true, outline: true, tagged: true }
const tmp = mkdtempSync(join(tmpdir(), 'manual-'))

function cariHalaman(pdf) {
  const teks = execFileSync('pdftotext', ['-layout', pdf, '-'], { maxBuffer: 64 * 1024 * 1024 }).toString()
  const halaman = teks.split('\f')
  return entri.map((t) => halaman.findIndex((h) => h.includes(t)) + 1)
}

writeFileSync(join(tmp, 'a.pdf'), await page.pdf(opsi))
let nomor = cariHalaman(join(tmp, 'a.pdf'))
await page.evaluate((nomor) => window.__entri.forEach((d, i) => {
  if (d.bab) d.el.querySelector('.hal').textContent = nomor[i] || ''
  else d.el.textContent += ` (halaman ${nomor[i]})`
}), nomor)
writeFileSync(join(tmp, 'b.pdf'), await page.pdf(opsi))
const cek = cariHalaman(join(tmp, 'b.pdf'))
// Penanda hanya untuk mencari halaman; dibuang dari PDF akhir agar tidak ikut tersalin. Posisinya absolut, jadi tata letak tidak berubah.
await page.evaluate(() => document.querySelectorAll('span').forEach((s) => { if (/^QQ\d\dQQ$/.test(s.textContent)) s.remove() }))
writeFileSync(HASIL, await page.pdf(opsi))
await browser.close()

const hilang = entri.filter((_, i) => !cek[i])
if (hilang.length) console.log('PERINGATAN: judul tidak ditemukan di PDF:', hilang.join(', '))
if (cek.some((n, i) => n !== nomor[i])) console.log('PERINGATAN: nomor halaman bergeser setelah daftar isi diisi')
console.log('PDF:', HASIL)
console.log(execFileSync('pdfinfo', [HASIL]).toString().split('\n').filter((l) => /Pages|File size/.test(l)).join('\n'))
