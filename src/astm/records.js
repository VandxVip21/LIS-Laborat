'use strict';
// ASTM E1394 / CLSI LIS2-A2: parsing record H, P, O, R, Q, L dan membangun balasan host query.

function unescapeAstm(v, d) {
  if (!v || !v.includes(d.esc)) return v || '';
  const e = d.esc;
  return v
    .split(`${e}F${e}`).join(d.field)
    .split(`${e}S${e}`).join(d.comp)
    .split(`${e}R${e}`).join(d.rep)
    .split(`${e}E${e}`).join(e);
}

// Komponen terpanjang biasanya nomor sampel/barcode (mis. Sysmex: "^^   2612110014-01^B").
function longestPart(values) {
  return values.map((x) => (x || '').trim()).filter(Boolean).sort((a, b) => b.length - a.length)[0] || '';
}

function parseAstm(text) {
  const lines = text
    .split(/\r\n|\r|\n/)
    .map((l) => l.replace(/^\x02?[0-7](?=[A-Za-z]\|)/, '')) // buang nomor frame bila ikut terbawa
    .filter((l) => /^[A-Za-z]\|/.test(l) || /^H.{4}/.test(l));

  const h = lines.find((l) => l[0].toUpperCase() === 'H');
  const d = h
    ? { field: h[1], rep: h[2], comp: h[3], esc: h[4] }
    : { field: '|', rep: '\\', comp: '^', esc: '&' };

  const comps = (v) => (v || '').split(d.rep)[0].split(d.comp);
  const out = { delims: d, sender: '', specimens: [], queries: [] };
  let patient = null;
  let cur = null;

  for (const line of lines) {
    const f = line.split(d.field);
    const type = f[0].toUpperCase();
    if (type === 'H') {
      out.sender = comps(f[4]).filter(Boolean).join(' ');
    } else if (type === 'P') {
      patient = {
        id: longestPart([...comps(f[2]), ...comps(f[3])]),
        name: comps(f[5]).map((x) => unescapeAstm(x, d)).filter(Boolean).join(' '),
        dob: (f[7] || '').trim(),
        sex: (f[8] || '').trim(),
      };
      cur = null;
    } else if (type === 'O') {
      const barcode = longestPart(comps(f[2])) || longestPart(comps(f[3]));
      cur = { barcode, patient, results: [] };
      out.specimens.push(cur);
    } else if (type === 'R') {
      if (!cur) { cur = { barcode: '', patient, results: [] }; out.specimens.push(cur); }
      const all = comps(f[2]).map((x) => x.trim());
      let codes = all.slice(3).filter(Boolean);
      if (!codes.length) codes = all.filter(Boolean);
      cur.results.push({
        codes,
        value: unescapeAstm(comps(f[3]).map((x) => x.trim()).find(Boolean) || '', d),
        units: comps(f[4])[0].trim(),
        refRange: (f[5] || '').trim(),
        flag: (f[6] || '').trim(),
        status: (f[8] || '').trim(),
        completedAt: (f[12] || '').trim(),
      });
    } else if (type === 'Q') {
      const ids = (f[2] || '').split(d.rep).map((r) => longestPart(r.split(d.comp))).filter(Boolean);
      out.queries.push({ barcodes: ids });
    }
  }
  return out;
}

function astmTimestamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

const clean = (v) => String(v ?? '').replace(/[|\\^&\r\n]/g, ' ').trim();

// Balasan host query: daftar tes untuk barcode yang ditanyakan alat.
// testFormat menyesuaikan manual alat, mis. "^^^{code}" (umum) atau "^^^^{code}^1" (Sysmex).
function buildQueryReply({ barcode, patient, codes, found, testFormat = '^^^{code}' }) {
  const lines = [`H|\\^&|||LIS^1.0|||||||P|1394-97|${astmTimestamp()}`];

  const p = new Array(9).fill('');
  p[0] = 'P'; p[1] = '1';
  p[2] = clean(patient?.no_rm);
  p[5] = clean(patient?.nama);
  const dob = patient?.tgl_lahir;
  p[7] = !dob ? '' : dob instanceof Date ? astmTimestamp(dob).slice(0, 8) : String(dob).slice(0, 10).replace(/-/g, '');
  p[8] = patient?.jk === 'L' ? 'M' : patient?.jk === 'P' ? 'F' : 'U';
  lines.push(p.join('|'));

  const o = new Array(26).fill('');
  o[0] = 'O'; o[1] = '1';
  o[2] = clean(barcode);
  o[4] = (codes || []).map((c) => testFormat.replace('{code}', clean(c))).join('\\');
  o[5] = 'R';
  o[11] = found ? 'N' : '';
  o[25] = found ? 'O' : 'Y'; // Y = tidak ada informasi untuk sampel ini
  lines.push(o.join('|'));

  lines.push('L|1|N');
  return lines.join('\r') + '\r';
}

module.exports = { parseAstm, buildQueryReply, astmTimestamp };
