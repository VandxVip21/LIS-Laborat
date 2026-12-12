#!/usr/bin/env node
'use strict';
// Ubah rekaman teks terminal (hasil capture.sh) menjadi gambar PNG bergaya jendela terminal,
// lalu ambil screenshot mockup dashboard. Butuh google-chrome (atau chromium) dan ImageMagick 7 (magick).
// Pemakaian: node render.js <folder-rekaman> <folder-output>
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const [capDir, outDir] = process.argv.slice(2);
const work = path.join(capDir, 'html');
const chrome = process.env.CHROME || 'google-chrome';
const profile = path.join(capDir, 'chrome-profile');
fs.mkdirSync(work, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

// gambar -> { judul jendela, file rekaman yang digabung }
const shots = {
  'uji-unit.png':               { title: 'bash — lis-interface', files: ['01-unit-test.txt'] },
  'uji-e2e.png':                { title: 'bash — lis-interface', files: ['18-e2e-test.txt'] },
  'service-log.png':            { title: 'bash — lis-interface (service)', files: ['06-service-log.txt'] },
  'simulator-astm-query.png':   { title: 'bash — simulator alat', files: ['03-sim-astm.txt'] },
  'simulator-hl7.png':          { title: 'bash — simulator alat', files: ['04-sim-hl7.txt', '05-sim-unknown.txt'] },
  'db-hasil.png':               { title: 'mysql — lis', files: ['07-db-hasil.txt'] },
  'db-instrument-message.png':  { title: 'mysql — lis', files: ['08-db-message.txt'] },
  'dashboard-d1-d3-d5b.png':    { title: 'mysql — lis (user lis_dashboard, read-only)', files: ['10-d1.txt', '11-d3.txt', '12-d5b.txt'] },
  'dashboard-d9-status-alat.png': { title: 'mysql — lis (user lis_dashboard, read-only)', files: ['13-d9.txt'] },
  'dashboard-d10-pesan-bermasalah.png': { title: 'mysql — lis (user lis_dashboard, read-only)', files: ['14-d10a.txt', '15-d10b.txt'] },
  'dashboard-d16-sebaran-flag.png': { title: 'mysql — lis (user lis_dashboard, read-only)', files: ['16-d16.txt'] },
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function colorLine(raw) {
  if (raw.startsWith('$ ')) return `<div class="cmd"><span class="ps">$</span> <b>${esc(raw.slice(2))}</b></div>`;
  if (raw.startsWith('mysql> ')) return `<div class="cmd"><span class="my">mysql&gt;</span> <b>${esc(raw.slice(7))}</b></div>`;
  if (raw.startsWith('-- ')) return `<div class="ln cm">${esc(raw)}</div>`;
  let h = esc(raw);
  if (/^[+][-+]+$/.test(raw)) return `<div class="tb bd">${h}</div>`;
  const cls = /^[|]/.test(raw) ? 'tb' : /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d (INFO |WARN |ERROR) \[/.test(raw) ? 'ln log' : 'ln';
  h = h
    .replace(/^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) (INFO |WARN |ERROR)/, (_, t, l) =>
      `<span class="ts">${t}</span> <span class="${l.trim().toLowerCase()}">${l}</span>`)
    .replace(/(\[[^\]]+\])(?= )/, '<span class="tag">$1</span>')
    .replace(/^(✔)/, '<span class="ok">$1</span>')
    .replace(/^(﹣)/, '<span class="dim">$1</span>')
    .replace(/^(ℹ)/, '<span class="info">$1</span>')
    .replace(/(# set RUN_E2E=1[^<]*)$/, '<span class="dim">$1</span>')
    .replace(/(\(\d+(?:\.\d+)?ms\))/, '<span class="dim">$1</span>')
    .replace(/\b(TIDAK_DIKENAL|barcode tidak dikenal(?::)?|kode alat belum dimapping|sudah verifikasi, tidak ditimpa)/g, '<span class="warn">$1</span>')
    .replace(/\b(GAGAL)\b/g, '<span class="error">$1</span>')
    .replace(/(=\d+(?:\.\d+)? )(LL|HH)\b/g, '$1<span class="error">$2</span>')
    .replace(/^(\*{5,} \d+\. row \*{5,})$/, '<span class="bd">$1</span>')
    .replace(/^(\s*[a-z_]+):/, '<span class="tag">$1</span>:')
    .replace(/(?<=^|\s)\|(?=\s|$)/g, '<span class="bd">|</span>');
  return `<div class="${cls}">${h || '&nbsp;'}</div>`;
}

for (const [png, spec] of Object.entries(shots)) {
  const text = spec.files.map((f) => fs.readFileSync(path.join(capDir, f), 'utf8').replace(/\s+$/, '')).join('\n\n');
  const lines = text.split('\n');
  const body = lines.filter((l) => !l.startsWith('$ ') && !l.startsWith('mysql> '));
  // Tabel tidak boleh dilipat; baris lain dilipat pada 150 kolom.
  const isTable = (l) => /^[+|]/.test(l);
  const tableCols = Math.max(0, ...body.filter(isTable).map((l) => [...l].length));
  const otherCols = Math.max(0, ...body.filter((l) => !isTable(l)).map((l) => [...l].length));
  const cols = Math.max(96, tableCols, Math.min(150, otherCols));
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;background:#eef0f3}
    .wrap{padding:28px;display:inline-block}
    .win{width:calc(${cols}ch + 40px);background:#1c1f26;border-radius:10px;overflow:hidden;
         box-shadow:0 0 0 1px #c9ced6;font:13px/1.55 "DejaVu Sans Mono","Ubuntu Mono",monospace;color:#d7dae0}
    .bar{background:#2a2e37;height:32px;display:flex;align-items:center;padding:0 12px;gap:8px;position:relative}
    .dot{width:12px;height:12px;border-radius:50%}
    .t{position:absolute;left:0;right:0;text-align:center;color:#9aa1ad;font:12px "DejaVu Sans",sans-serif;pointer-events:none}
    .term{padding:14px 20px 18px}
    .ln{white-space:pre-wrap;overflow-wrap:anywhere}
    .tb{white-space:pre}
    .log{padding-left:41ch;text-indent:-41ch}
    .cmd{white-space:pre-wrap;overflow-wrap:anywhere;margin:2px 0 6px;color:#fff}
    .ps{color:#7ee787;font-weight:bold}.my{color:#56d4dd;font-weight:bold}
    .cm{color:#8b949e;font-style:italic}.bd{color:#5c6370}
    .ts{color:#8b949e}.info{color:#79b8ff}.warn{color:#e3b341}.error{color:#ff7b72;font-weight:bold}
    .tag{color:#d2a8ff}.ok{color:#7ee787}.dim{color:#6e7681}
  </style></head><body><div class="wrap"><div class="win">
    <div class="bar"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span>
    <span class="dot" style="background:#28c840"></span><div class="t">${esc(spec.title)}</div></div>
    <div class="term">${lines.map(colorLine).join('')}</div></div></div></body></html>`;

  const htmlFile = path.join(work, png.replace('.png', '.html'));
  fs.writeFileSync(htmlFile, html);
  const raw = path.join(work, png);
  const width = Math.ceil(cols * 8.2) + 160;
  const height = lines.length * 22 + lines.filter((l) => l.startsWith('mysql> ') || l.startsWith('$ ')).length * 60 + 200;
  execFileSync(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    `--user-data-dir=${profile}`,
    '--force-device-scale-factor=2', `--window-size=${width},${height}`,
    `--screenshot=${raw}`, `file://${htmlFile}`,
  ], { stdio: 'ignore' });
  // Potong latar kosong, sisakan margin seragam
  execFileSync('magick', [raw, '-trim', '+repage', '-bordercolor', '#eef0f3', '-border', '32', '-strip', path.join(outDir, png)]);
  console.log(png);
}

// Mockup dashboard (halaman statis di docs/mockup/)
{
  const page = path.resolve(__dirname, '../../mockup/dashboard-operasional.html');
  const raw = path.join(work, 'mockup-raw.png');
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    `--user-data-dir=${profile}`, '--force-device-scale-factor=2', '--window-size=1500,1450',
    `--screenshot=${raw}`, `file://${page}`], { stdio: 'ignore' });
  execFileSync('magick', [raw, '-trim', '+repage', '-bordercolor', '#f4f7f6', '-border', '40', '-strip',
    path.join(outDir, 'mockup-dashboard-operasional.png')]);
  console.log('mockup-dashboard-operasional.png');
}
