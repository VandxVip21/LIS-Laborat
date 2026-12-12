'use strict';
// Menghubungkan satu baris tabel `alat` ke transport + protokolnya.

const { AstmLink } = require('./astm/link');
const { parseAstm, buildQueryReply } = require('./astm/records');
const { MllpLink, parseHl7, buildAck } = require('./hl7/hl7');
const transport = require('./transport');
const { child } = require('./logger');

function describe(summaries) {
  return summaries.map((s) => {
    if (s.unknown) return `${s.barcode || '(tanpa barcode)'}: barcode tidak dikenal`;
    const ok = s.saved.map((x) => `${x.code}=${x.nilai}${x.flag && x.flag !== 'N' ? ' ' + x.flag : ''}`).join(', ');
    const skip = s.skipped.map((x) => `${x.code} (${x.reason})`).join(', ');
    return `${s.barcode}: ${s.saved.length} tersimpan${ok ? ' [' + ok + ']' : ''}${skip ? '; dilewati: ' + skip : ''}`;
  }).join(' | ');
}

async function handleAstmMessage(alat, text, lab, log, link) {
  const messageId = await lab.logMessage(alat.id, 'IN', text);
  let parsed;
  try {
    parsed = parseAstm(text);
  } catch (e) {
    await lab.setMessageStatus(messageId, 'GAGAL', `parse: ${e.message}`);
    log.error(`Gagal parse ASTM: ${e.message}`);
    return;
  }

  // Host query dibalas dulu, alat menunggu jawaban.
  if (parsed.queries.length && link) {
    for (const q of parsed.queries) {
      for (const bc of q.barcodes.length ? q.barcodes : ['']) {
        try {
          const wl = alat.bidirectional ? await lab.worklistFor(alat, bc) : { barcode: bc, found: false, codes: [], pasien: null };
          const reply = buildQueryReply({
            barcode: bc, patient: wl.pasien, codes: wl.codes, found: wl.found,
            testFormat: process.env[`ASTM_TEST_FORMAT_${alat.id}`] || process.env.ASTM_TEST_FORMAT || '^^^{code}',
          });
          await lab.logMessage(alat.id, 'OUT', reply, bc);
          await link.send(reply);
          log.info(`Query ${bc || '(kosong)'}: ${wl.found ? 'dikirim ' + wl.codes.join(',') : 'tidak ada order'}`);
        } catch (e) {
          log.error(`Gagal membalas query ${bc}: ${e.message}`);
        }
      }
    }
  }

  try {
    const summaries = await lab.processResults(alat, parsed, text, messageId);
    if (summaries.length) log.info(describe(summaries));
  } catch (e) {
    await lab.setMessageStatus(messageId, 'GAGAL', e.message).catch(() => {});
    log.error(`Gagal menyimpan hasil: ${e.message}`);
  }
}

async function handleHl7Message(alat, text, lab, log, link) {
  const messageId = await lab.logMessage(alat.id, 'IN', text);
  let parsed;
  try {
    parsed = parseHl7(text);
  } catch (e) {
    await lab.setMessageStatus(messageId, 'GAGAL', `parse: ${e.message}`);
    log.error(`Gagal parse HL7: ${e.message}`);
    link?.send(buildAck(null, 'AR', e.message));
    return;
  }
  try {
    const summaries = await lab.processResults(alat, parsed, text, messageId);
    if (summaries.length) log.info(describe(summaries));
    link?.send(buildAck(parsed, 'AA'));
  } catch (e) {
    await lab.setMessageStatus(messageId, 'GAGAL', e.message).catch(() => {});
    log.error(`Gagal menyimpan hasil: ${e.message}`);
    link?.send(buildAck(parsed, 'AE', 'Gagal menyimpan hasil'));
  }
}

async function startConnector(alat, lab) {
  const log = child(`${alat.nama}`);
  const isHl7 = alat.protokol === 'HL7';

  const onSession = (session) => {
    log.info(`Sesi baru ${session.id} (${isHl7 ? 'HL7/MLLP' : 'ASTM'})`);
    if (isHl7) {
      const link = new MllpLink(session.write);
      link.on('message', (m) => handleHl7Message(alat, m, lab, log, link).catch((e) => log.error(e.message)));
      session.onData((d) => link.feed(d));
    } else {
      const link = new AstmLink(session.write);
      link.on('warn', (w) => log.warn(w));
      link.on('message', (m) => handleAstmMessage(alat, m, lab, log, link).catch((e) => log.error(e.message)));
      session.onData((d) => link.feed(d));
    }
    session.onClose(() => log.info(`Sesi ${session.id} ditutup`));
  };

  switch (alat.koneksi) {
    case 'TCP_SERVER': {
      const t = await transport.tcpServer({ host: process.env.LISTEN_HOST || '0.0.0.0', port: alat.port }, onSession, log);
      log.info(`Menunggu alat di port ${t.address().port} (${alat.protokol})`);
      return t;
    }
    case 'TCP_CLIENT':
      return transport.tcpClient({ host: alat.host, port: alat.port }, onSession, log);
    case 'SERIAL':
      return transport.serial({ port: alat.port }, onSession, log);
    case 'FOLDER':
      log.info(`Memantau folder ${alat.host}`);
      return transport.folder({ host: alat.host }, (content) =>
        (isHl7 ? handleHl7Message : handleAstmMessage)(alat, content, lab, log, null), log);
    default:
      throw new Error(`Jenis koneksi ${alat.koneksi} tidak dikenal`);
  }
}

module.exports = { startConnector, handleAstmMessage, handleHl7Message };
