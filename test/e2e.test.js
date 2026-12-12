'use strict';
// Uji ujung ke ujung: simulator alat -> service -> tabel hasil di database LIS.
// Butuh database berisi lis_schema.sql + sql/01 + sql/02. Jalankan dengan:
//   RUN_E2E=1 DB_USER=... DB_PASS=... npm test
const test = require('node:test');
const assert = require('node:assert/strict');

const skip = !process.env.RUN_E2E && 'set RUN_E2E=1 untuk uji dengan database';

test('alat -> LIS -> tabel hasil', { skip }, async (t) => {
  const { createPool } = require('../src/index');
  const { LabService } = require('../src/services/labService');
  const { startConnector } = require('../src/connector');
  const sim = require('../tools/simulator');

  const pool = createPool();
  const q = async (sql, p) => (await pool.query(sql, p))[0];
  const [{ id: orderId }] = await q("SELECT id FROM lab_order WHERE no_lab='2612110014'");
  await q('DELETE r FROM hasil_riwayat r JOIN hasil h ON h.id=r.hasil_id WHERE h.order_id=?', [orderId]);
  await q("UPDATE hasil SET nilai=NULL, nilai_numerik=NULL, flag=NULL, sumber='MANUAL', alat_id=NULL, status='KOSONG' WHERE order_id=?", [orderId]);
  await q("UPDATE lab_order SET status='DITERIMA' WHERE id=?", [orderId]);
  await q('DELETE FROM instrument_message');

  const [{ id: userId }] = await q("SELECT id FROM users WHERE username='interface'");
  const lab = new LabService(pool, { systemUserId: userId, log: console });
  const [sysmex] = await q('SELECT * FROM alat WHERE id=1');
  const [mindray] = await q('SELECT * FROM alat WHERE id=2');
  const c1 = await startConnector({ ...sysmex, port: 0 }, lab);
  const c2 = await startConnector({ ...mindray, port: 0 }, lab);
  t.after(async () => { await c1.close(); await c2.close(); await pool.end(); });
  const p1 = c1.address().port, p2 = c2.address().port;
  const wait = () => new Promise((r) => setTimeout(r, 400));

  // 1. Host query: LIS harus mengirim kode tes panel Darah Lengkap untuk alat ini
  const reply = await sim.sendAstm({ port: p1, text: sim.sampleQuery('2612110014-01'), waitReply: true });
  assert.match(reply, /\^\^\^HGB/);
  assert.match(reply, /\^\^\^WBC/);
  assert.match(reply, /\^\^\^PLT/);
  assert.doesNotMatch(reply, /GLU/);

  // 2. Hasil hematologi via ASTM
  await sim.sendAstm({ port: p1, text: sim.sampleAstm('2612110014-01') });
  // 3. Hasil kimia via HL7
  const ack = await sim.sendHl7({ port: p2, text: sim.sampleHl7('2612110014-02') });
  assert.match(ack, /MSA\|AA/);
  await wait();

  const rows = await q(
    `SELECT t.kode, h.nilai, h.flag, h.status, h.sumber, h.rujukan_teks FROM hasil h JOIN lab_test t ON t.id=h.test_id
      WHERE h.order_id=? ORDER BY t.urutan_cetak`, [orderId]);
  const by = Object.fromEntries(rows.map((r) => [r.kode, r]));
  assert.equal(by.HGB.nilai, '12.4');  assert.equal(by.HGB.flag, 'N');
  assert.equal(by.WBC.nilai, '3.10');  assert.equal(by.WBC.flag, 'L');
  assert.equal(by.HCT.nilai, '44.8');  assert.equal(by.HCT.flag, 'H');
  assert.equal(by.PLT.nilai, '18');    assert.equal(by.PLT.flag, 'LL');
  assert.equal(by.GDS.nilai, '118');   assert.equal(by.GDS.flag, 'N');
  for (const r of rows) { assert.equal(r.status, 'DRAFT'); assert.equal(r.sumber, 'ALAT'); }

  const [{ status }] = await q('SELECT status FROM lab_order WHERE id=?', [orderId]);
  assert.equal(status, 'PROSES');

  const msgs = await q('SELECT arah, status_parse, error_msg FROM instrument_message ORDER BY id');
  assert.equal(msgs.filter((m) => m.arah === 'OUT').length, 1);
  const astmIn = msgs.filter((m) => m.arah === 'IN');
  assert.ok(astmIn.every((m) => m.status_parse === 'OK'));
  assert.ok(astmIn.some((m) => /RBC: kode alat belum dimapping/.test(m.error_msg || '')));

  // 4. Kirim ulang dengan nilai berbeda -> tercatat di hasil_riwayat
  await sim.sendAstm({ port: p1, text: sim.sampleAstm('2612110014-01').replace('|18|', '|22|') });
  await wait();
  const hist = await q(`SELECT r.nilai_lama, r.nilai_baru FROM hasil_riwayat r JOIN hasil h ON h.id=r.hasil_id WHERE h.order_id=?`, [orderId]);
  assert.deepEqual(hist.map((h) => [h.nilai_lama, h.nilai_baru]), [['18', '22']]);

  // 5. Setelah diverifikasi, hasil alat tidak boleh menimpa
  await q("UPDATE hasil SET status='VERIFIKASI' WHERE order_id=?", [orderId]);
  await sim.sendAstm({ port: p1, text: sim.sampleAstm('2612110014-01').replace('|12.4|', '|9.9|') });
  await wait();
  const [{ nilai }] = await q(`SELECT h.nilai FROM hasil h JOIN lab_test t ON t.id=h.test_id WHERE h.order_id=? AND t.kode='HGB'`, [orderId]);
  assert.equal(nilai, '12.4');

  // 6. Barcode tak dikenal
  await sim.sendAstm({ port: p1, text: sim.sampleAstm('9999999999-01') });
  await wait();
  const [last] = await q('SELECT status_parse FROM instrument_message ORDER BY id DESC LIMIT 1');
  assert.equal(last.status_parse, 'TIDAK_DIKENAL');
});
