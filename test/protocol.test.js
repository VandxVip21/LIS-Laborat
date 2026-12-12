'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AstmLink, buildFrames, checksum, C } = require('../src/astm/link');
const { parseAstm, buildQueryReply } = require('../src/astm/records');
const { MllpLink, parseHl7, buildAck } = require('../src/hl7/hl7');
const { parseNumber, computeFlag, instrumentFlag } = require('../src/services/flag');
const { sampleAstm, sampleQuery, sampleHl7 } = require('../tools/simulator');

test('checksum ASTM sesuai contoh standar', () => {
  // "1H|\^&\r" + ETX: jumlah byte mod 256
  const body = '1H|\\^&\r\x03';
  let s = 0; for (const ch of body) s = (s + ch.charCodeAt(0)) & 0xff;
  assert.equal(checksum(body), s.toString(16).toUpperCase().padStart(2, '0'));
});

test('record panjang dipecah dengan ETB lalu ETX', () => {
  const long = 'R|1|' + 'x'.repeat(600) + '\r';
  const frames = buildFrames(long);
  assert.equal(frames.length, 3);
  assert.equal(frames[0][frames[0].length - 5], C.ETB);
  assert.equal(frames[2][frames[2].length - 5], C.ETX);
});

function pair() {
  let a, b;
  a = new AstmLink((buf) => setImmediate(() => b.feed(buf)), { timeoutMs: 2000 });
  b = new AstmLink((buf) => setImmediate(() => a.feed(buf)), { timeoutMs: 2000 });
  return [a, b];
}

test('handshake ENQ/ACK dua arah mengirim pesan utuh', async () => {
  const [alat, lis] = pair();
  const text = sampleAstm('2612110014-01') + 'C|1|' + 'y'.repeat(500) + '\r';
  const got = new Promise((r) => lis.once('message', r));
  await alat.send(text);
  assert.equal(await got, text.split('\r').filter(Boolean).join('\r') + '\r');
});

test('frame dengan checksum salah ditolak (NAK) lalu dikirim ulang', async () => {
  let corrupt = true;
  let lis;
  const alat = new AstmLink((buf) => {
    let b = Buffer.from(buf);
    if (corrupt && b[0] === C.STX) { b[b.length - 3] = 0x5a; corrupt = false; }
    setImmediate(() => lis.feed(b));
  }, { timeoutMs: 2000 });
  lis = new AstmLink((buf) => setImmediate(() => alat.feed(buf)), { timeoutMs: 2000 });
  const warns = [];
  lis.on('warn', (w) => warns.push(w));
  const got = new Promise((r) => lis.once('message', r));
  await alat.send('H|\\^&\rL|1|N\r');
  assert.equal(await got, 'H|\\^&\rL|1|N\r');
  assert.equal(warns.length, 1);
});

test('mode mentah tanpa framing terdeteksi otomatis', async () => {
  const lis = new AstmLink(() => {});
  const got = new Promise((r) => lis.once('message', r));
  lis.feed(Buffer.from('H|\\^&|||X\r\nP|1\r\nO|1|BC1\r\nR|1|^^^GLU|99|mg/dL\r\nL|1|N\r\n', 'latin1'));
  const parsed = parseAstm(await got);
  assert.equal(parsed.specimens[0].barcode, 'BC1');
  assert.deepEqual(parsed.specimens[0].results[0].codes, ['GLU']);
});

test('parser ASTM: barcode, kode, nilai, flag (format Sysmex)', () => {
  const p = parseAstm(sampleAstm('2612110014-01'));
  assert.equal(p.specimens.length, 1);
  const s = p.specimens[0];
  assert.equal(s.barcode, '2612110014-01');
  assert.equal(s.results.length, 5);
  assert.deepEqual(s.results[0].codes, ['WBC', '1']);
  assert.equal(s.results[0].value, '3.10');
  assert.equal(s.results[0].flag, 'L');
  assert.equal(s.results[4].value, '18');
});

test('parser ASTM: host query', () => {
  const p = parseAstm(sampleQuery('2612110014-01'));
  assert.deepEqual(p.queries, [{ barcodes: ['2612110014-01'] }]);
});

test('balasan query berisi kode tes dan bisa di-parse ulang', () => {
  const r = buildQueryReply({ barcode: 'BC9', patient: { no_rm: '1', nama: 'A|B', jk: 'P', tgl_lahir: '1972-03-15' }, codes: ['WBC', 'HGB'], found: true });
  const lines = r.split('\r');
  assert.match(lines[1], /^P\|1\|1\|\|\|A B\|\|19720315\|F$/);
  assert.match(lines[2], /^O\|1\|BC9\|\|\^\^\^WBC\\\^\^\^HGB\|R\|/);
  assert.equal(parseAstm(r).specimens[0].barcode, 'BC9');
});

test('HL7: MLLP, parse ORU^R01, ACK', () => {
  const msgs = [];
  const link = new MllpLink(() => {});
  link.on('message', (m) => msgs.push(m));
  const msg = sampleHl7('2612110014-02');
  const framed = Buffer.concat([Buffer.from([0x0b]), Buffer.from(msg), Buffer.from([0x1c, 0x0d])]);
  link.feed(framed.subarray(0, 20));
  link.feed(framed.subarray(20));
  assert.equal(msgs.length, 1);
  const p = parseHl7(msgs[0]);
  assert.equal(p.type, 'ORU^R01');
  assert.equal(p.specimens[0].barcode, '2612110014-02');
  assert.deepEqual(p.specimens[0].results[0].codes, ['GLU']);
  assert.equal(p.specimens[0].results[0].value, '118');
  const ack = buildAck(p);
  assert.match(ack, /\rMSA\|AA\|\d+\r$/);
});

test('flag: kritis didahulukan, lalu L/H, fallback flag alat', () => {
  const ref = { nilai_min: '150', nilai_max: '400', kritis_min: '20', kritis_max: '1000' };
  assert.equal(computeFlag(18, ref), 'LL');
  assert.equal(computeFlag(120, ref), 'L');
  assert.equal(computeFlag(250, ref), 'N');
  assert.equal(computeFlag(450, ref), 'H');
  assert.equal(computeFlag(1200, ref), 'HH');
  assert.equal(computeFlag(5, null), null);
  assert.equal(instrumentFlag('H'), 'H');
  assert.equal(instrumentFlag(''), null);
  assert.deepEqual(parseNumber('3,10'), { num: 3.1, prefix: '' });
  assert.deepEqual(parseNumber('<0.5'), { num: 0.5, prefix: '<' });
  assert.equal(parseNumber('Negatif'), null);
});
