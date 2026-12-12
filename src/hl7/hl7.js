'use strict';
// HL7 v2.x: framing MLLP (VT ... FS CR), parsing ORU^R01, dan membuat ACK.

const { EventEmitter } = require('node:events');

const VT = 0x0b, FS = 0x1c, CR = 0x0d;

class MllpLink extends EventEmitter {
  constructor(write) {
    super();
    this.write = write;
    this.buf = Buffer.alloc(0);
  }

  feed(data) {
    this.buf = Buffer.concat([this.buf, data]);
    for (;;) {
      const s = this.buf.indexOf(VT);
      if (s < 0) { this.buf = Buffer.alloc(0); return; }
      const e = this.buf.indexOf(FS, s + 1);
      if (e < 0) { if (s > 0) this.buf = this.buf.subarray(s); return; }
      const msg = this.buf.subarray(s + 1, e).toString('latin1');
      let next = e + 1;
      if (this.buf[next] === CR) next++;
      this.buf = this.buf.subarray(next);
      this.emit('message', msg);
    }
  }

  send(text) {
    this.write(Buffer.concat([Buffer.from([VT]), Buffer.from(text, 'latin1'), Buffer.from([FS, CR])]));
  }
}

function unescapeHl7(v, d) {
  if (!v || !v.includes(d.esc)) return v || '';
  const e = d.esc;
  return v
    .split(`${e}F${e}`).join(d.field)
    .split(`${e}S${e}`).join(d.comp)
    .split(`${e}R${e}`).join(d.rep)
    .split(`${e}T${e}`).join(d.sub)
    .split(`${e}E${e}`).join(e);
}

const longestPart = (values) =>
  values.map((x) => (x || '').trim()).filter(Boolean).sort((a, b) => b.length - a.length)[0] || '';

function parseHl7(text) {
  const segs = text.split(/\r\n|\r|\n/).filter(Boolean);
  const msh = segs.find((s) => s.startsWith('MSH'));
  if (!msh) throw new Error('Bukan pesan HL7: segmen MSH tidak ditemukan');

  const fs = msh[3];
  const enc = msh.split(fs)[1] || '^~\\&';
  const d = { field: fs, comp: enc[0] || '^', rep: enc[1] || '~', esc: enc[2] || '\\', sub: enc[3] || '&' };

  // MSH-n = elemen ke n-1 (karena MSH-1 adalah pemisah itu sendiri); segmen lain: elemen ke n.
  const get = (seg, n) => {
    const f = seg.split(d.field);
    return seg.startsWith('MSH') ? (f[n - 1] || '') : (f[n] || '');
  };
  const comps = (v) => (v || '').split(d.rep)[0].split(d.comp);

  const out = {
    delims: d,
    type: comps(get(msh, 9)).filter(Boolean).join('^'),
    controlId: get(msh, 10),
    version: get(msh, 12) || '2.3.1',
    sendingApp: comps(get(msh, 3))[0],
    sendingFacility: comps(get(msh, 4))[0],
    specimens: [],
  };

  let patient = null;
  let cur = null;
  for (const s of segs) {
    const t = s.slice(0, 3);
    if (t === 'PID') {
      patient = {
        id: longestPart(comps(get(s, 3)).slice(0, 1).concat(comps(get(s, 2)).slice(0, 1))),
        name: comps(get(s, 5)).filter(Boolean).join(' '),
        dob: get(s, 7),
        sex: get(s, 8),
      };
      cur = null;
    } else if (t === 'OBR') {
      cur = { barcode: comps(get(s, 3))[0].trim() || comps(get(s, 2))[0].trim(), patient, results: [] };
      out.specimens.push(cur);
    } else if (t === 'SPM') {
      if (cur && !cur.barcode) cur.barcode = longestPart(comps(get(s, 2)));
    } else if (t === 'OBX') {
      if (get(s, 2) === 'ED') continue; // gambar/histogram, bukan nilai
      if (!cur) { cur = { barcode: '', patient, results: [] }; out.specimens.push(cur); }
      cur.results.push({
        codes: comps(get(s, 3)).map((x) => x.trim()).filter(Boolean),
        value: unescapeHl7(get(s, 5), d).trim(),
        units: comps(get(s, 6))[0].trim(),
        refRange: get(s, 7).trim(),
        flag: get(s, 8).trim(),
        status: get(s, 11).trim(),
        completedAt: get(s, 14).trim(),
      });
    }
  }
  return out;
}

function hl7Timestamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

function buildAck(parsed, code = 'AA', text = '') {
  const ts = hl7Timestamp();
  const trigger = (parsed?.type || '').split('^')[1] || 'R01';
  const safe = (v) => String(v || '').replace(/[|^~\\&\r\n]/g, ' ');
  return [
    `MSH|^~\\&|LIS|LAB|${safe(parsed?.sendingApp)}|${safe(parsed?.sendingFacility)}|${ts}||ACK^${trigger}|ACK${ts}|P|${parsed?.version || '2.3.1'}`,
    `MSA|${code}|${safe(parsed?.controlId)}${text ? '|' + safe(text).slice(0, 80) : ''}`,
  ].join('\r') + '\r';
}

module.exports = { MllpLink, parseHl7, buildAck, hl7Timestamp };
