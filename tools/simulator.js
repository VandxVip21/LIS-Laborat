#!/usr/bin/env node
'use strict';
// Simulator alat lab: mengirim hasil (dan host query) ke service seperti alat sungguhan.
//
// Contoh:
//   node tools/simulator.js --proto astm --port 5100 --barcode 2612110014-01
//   node tools/simulator.js --proto astm --port 5100 --barcode 2612110014-01 --query
//   node tools/simulator.js --proto hl7  --port 5200 --barcode 2612110014-02
//   node tools/simulator.js --proto astm --port 5100 --file contoh/pesan.astm

const net = require('node:net');
const fs = require('node:fs');
const { AstmLink } = require('../src/astm/link');
const { MllpLink } = require('../src/hl7/hl7');
const { astmTimestamp } = require('../src/astm/records');

function sampleAstm(barcode) {
  const t = astmTimestamp();
  return [
    `H|\\^&|||XN-350^00-21^11001^^^^12345678||||||||E1394-97`,
    `P|1|||||||F`,
    `O|1||^^${barcode}^B|^^^^WBC\\^^^^RBC\\^^^^HGB\\^^^^HCT\\^^^^PLT|||||||N||||||||||||||F`,
    `R|1|^^^^WBC^1|3.10|10*3/uL||L||||||${t}`,
    `R|2|^^^^RBC^1|4.52|10*6/uL||N||||||${t}`,
    `R|3|^^^^HGB^1|12.4|g/dL||N||||||${t}`,
    `R|4|^^^^HCT^1|44.8|%||H||||||${t}`,
    `R|5|^^^^PLT^1|18|10*3/uL||L||||||${t}`,
    `L|1|N`,
  ].join('\r') + '\r';
}

function sampleQuery(barcode) {
  return [`H|\\^&|||XN-350^00-21^11001^^^^12345678||||||||E1394-97`, `Q|1|^^${barcode}^B||^^^ALL||||||||O`, `L|1|N`].join('\r') + '\r';
}

function sampleHl7(barcode) {
  const t = astmTimestamp();
  return [
    `MSH|^~\\&|BS-240|Mindray|||${t}||ORU^R01|${Date.now()}|P|2.3.1||||0||ASCII|||`,
    `PID|1||045821^^^^MR||Siti Aminah||19720315000000|F`,
    `OBR|1|${barcode}|${barcode}|Mindray^BS-240|N|${t}|${t}|||||||${t}|Serum|||||||||||||||||||||||||||||||||`,
    `OBX|1|NM|GLU|Glukosa|118|mg/dL|70-140|N|||F||118|${t}||||`,
  ].join('\r') + '\r';
}

function connect(host, port) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host, port }, () => resolve(s));
    s.once('error', reject);
  });
}

// Kirim pesan ASTM dengan handshake ENQ/ACK. Bila query=true, tunggu balasan order dari LIS.
async function sendAstm({ host = '127.0.0.1', port, text, waitReply = false, timeoutMs = 10000 }) {
  const socket = await connect(host, port);
  const link = new AstmLink((b) => socket.write(b), { timeoutMs });
  socket.on('data', (d) => link.feed(d));
  const reply = waitReply
    ? new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('LIS tidak membalas query')), timeoutMs);
        link.once('message', (m) => { clearTimeout(t); resolve(m); });
      })
    : null;
  await link.send(text);
  const r = reply ? await reply : null;
  await new Promise((res) => setTimeout(res, 100));
  socket.end();
  return r;
}

async function sendHl7({ host = '127.0.0.1', port, text, timeoutMs = 10000 }) {
  const socket = await connect(host, port);
  const link = new MllpLink((b) => socket.write(b));
  socket.on('data', (d) => link.feed(d));
  const ack = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Tidak ada ACK dari LIS')), timeoutMs);
    link.once('message', (m) => { clearTimeout(t); resolve(m); });
  });
  link.send(text);
  const a = await ack;
  socket.end();
  return a;
}

function args() {
  const a = {};
  const v = process.argv.slice(2);
  for (let i = 0; i < v.length; i++) {
    if (!v[i].startsWith('--')) continue;
    const k = v[i].slice(2);
    a[k] = v[i + 1] && !v[i + 1].startsWith('--') ? v[++i] : true;
  }
  return a;
}

async function main() {
  const a = args();
  const proto = (a.proto || 'astm').toLowerCase();
  const host = a.host || '127.0.0.1';
  const port = Number(a.port || (proto === 'hl7' ? 5200 : 5100));
  const barcode = a.barcode || '2612110014-01';
  const show = (s) => s.replace(/\r/g, '\n');

  if (proto === 'hl7') {
    const text = a.file ? fs.readFileSync(a.file, 'latin1') : sampleHl7(barcode);
    const ack = await sendHl7({ host, port, text });
    console.log('ACK dari LIS:\n' + show(ack));
    return;
  }
  if (a.query) {
    const reply = await sendAstm({ host, port, text: sampleQuery(barcode), waitReply: true });
    console.log('Balasan query dari LIS:\n' + show(reply));
  }
  const text = a.file ? fs.readFileSync(a.file, 'latin1') : sampleAstm(barcode);
  await sendAstm({ host, port, text });
  console.log(`Hasil ASTM untuk ${barcode} terkirim (${text.split('\r').filter(Boolean).length} record).`);
}

if (require.main === module) main().catch((e) => { console.error('Gagal:', e.message); process.exit(1); });

module.exports = { sendAstm, sendHl7, sampleAstm, sampleQuery, sampleHl7 };
