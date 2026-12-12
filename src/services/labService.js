'use strict';
// Logika LIS: simpan pesan mentah, cari order dari barcode, mapping kode alat,
// hitung flag, isi tabel hasil, dan siapkan daftar tes untuk host query.

const { parseNumber, computeFlag, instrumentFlag } = require('./flag');

class LabService {
  constructor(pool, { systemUserId, log }) {
    this.pool = pool;
    this.systemUserId = systemUserId;
    this.log = log;
  }

  async logMessage(alatId, arah, payload, barcode = null) {
    const [r] = await this.pool.query(
      'INSERT INTO instrument_message (alat_id, arah, barcode, payload) VALUES (?,?,?,?)',
      [alatId, arah, barcode ? String(barcode).slice(0, 30) : null, payload]
    );
    return r.insertId;
  }

  async setMessageStatus(id, status, errorMsg = null, barcode = undefined) {
    const sets = ['status_parse=?', 'error_msg=?'];
    const vals = [status, errorMsg ? String(errorMsg).slice(0, 255) : null];
    if (barcode !== undefined) { sets.push('barcode=?'); vals.push(barcode ? String(barcode).slice(0, 30) : null); }
    await this.pool.query(`UPDATE instrument_message SET ${sets.join(',')} WHERE id=?`, [...vals, id]);
  }

  // Barcode tabung (mis. 2612110014-01) -> order. Bila alat hanya kirim no lab, cari di lab_order.
  async findOrder(conn, barcode) {
    const bc = String(barcode || '').trim();
    if (!bc) return null;
    let [rows] = await conn.query(
      `SELECT o.id order_id, s.id spesimen_id, o.status FROM spesimen s JOIN lab_order o ON o.id=s.order_id WHERE s.barcode=?`,
      [bc]
    );
    if (!rows.length) {
      const noLab = bc.split(/[-_ ]/)[0];
      [rows] = await conn.query(
        `SELECT o.id order_id, NULL spesimen_id, o.status FROM lab_order o WHERE o.no_lab IN (?,?) OR o.no_order=? LIMIT 1`,
        [bc, noLab, bc]
      );
    }
    if (!rows.length) return null;
    const [[p]] = await conn.query(
      `SELECT p.id, p.no_rm, p.nama, p.jk, p.tgl_lahir, DATEDIFF(CURDATE(), p.tgl_lahir) umur_hari
         FROM lab_order o JOIN pasien p ON p.id=o.pasien_id WHERE o.id=?`,
      [rows[0].order_id]
    );
    return { ...rows[0], pasien: p };
  }

  // Parameter yang dipesan (panel dibuka jadi parameternya) -> id item order.
  async orderedParams(conn, orderId) {
    const [items] = await conn.query(
      `SELECT oi.id item_id, oi.test_id, t.is_panel FROM lab_order_item oi JOIN lab_test t ON t.id=oi.test_id
        WHERE oi.order_id=? AND oi.status='AKTIF'`,
      [orderId]
    );
    const map = new Map();
    const panels = items.filter((i) => i.is_panel);
    for (const i of items) if (!i.is_panel) map.set(i.test_id, i.item_id);
    if (panels.length) {
      const [rows] = await conn.query(
        `SELECT panel_id, test_id FROM lab_test_panel WHERE panel_id IN (?)`,
        [panels.map((p) => p.test_id)]
      );
      for (const r of rows) {
        const item = panels.find((p) => p.test_id === r.panel_id);
        if (!map.has(r.test_id)) map.set(r.test_id, item.item_id);
      }
    }
    return map;
  }

  async alatMapping(conn, alatId) {
    const [rows] = await conn.query('SELECT kode_alat, test_id, faktor FROM alat_test_map WHERE alat_id=?', [alatId]);
    return new Map(rows.map((r) => [r.kode_alat.trim().toUpperCase(), r]));
  }

  async referenceFor(conn, testId, pasien) {
    const [rows] = await conn.query(
      `SELECT * FROM nilai_rujukan
        WHERE test_id=? AND jk IN (?, 'S') AND ? BETWEEN umur_min_hari AND umur_max_hari
        ORDER BY (jk='S'), (umur_max_hari-umur_min_hari) LIMIT 1`,
      [testId, pasien.jk, pasien.umur_hari ?? 0]
    );
    return rows[0] || null;
  }

  // Simpan semua hasil satu spesimen. Mengembalikan ringkasan untuk log.
  async saveSpecimen(alat, spec) {
    const conn = await this.pool.getConnection();
    const summary = { barcode: spec.barcode, saved: [], skipped: [], orderId: null };
    try {
      await conn.beginTransaction();
      const order = await this.findOrder(conn, spec.barcode);
      if (!order) { summary.unknown = true; await conn.rollback(); return summary; }
      summary.orderId = order.order_id;
      if (order.status === 'BATAL') { summary.skipped.push({ code: '*', reason: 'order dibatalkan' }); await conn.rollback(); return summary; }

      const mapping = await this.alatMapping(conn, alat.id);
      const params = await this.orderedParams(conn, order.order_id);
      const testCache = new Map();

      for (const r of spec.results) {
        const code = r.codes[0] || '?';
        const m = r.codes.map((c) => mapping.get(c.toUpperCase())).find(Boolean);
        if (!m) { summary.skipped.push({ code, reason: 'kode alat belum dimapping' }); continue; }
        const itemId = params.get(m.test_id);
        if (!itemId) { summary.skipped.push({ code, reason: 'tidak dipesan di order ini' }); continue; }

        if (!testCache.has(m.test_id)) {
          const [[t]] = await conn.query('SELECT id, kode, tipe_hasil, satuan, desimal FROM lab_test WHERE id=?', [m.test_id]);
          testCache.set(m.test_id, t);
        }
        const test = testCache.get(m.test_id);

        let display = r.value;
        let num = null;
        const parsed = parseNumber(r.value);
        if (parsed) {
          num = parsed.num * Number(m.faktor || 1);
          if (!parsed.prefix && test.tipe_hasil !== 'TEKS') display = num.toFixed(test.desimal ?? 1);
          else display = `${parsed.prefix}${num}`;
        }
        if (display === '' || display == null) { summary.skipped.push({ code, reason: 'nilai kosong' }); continue; }

        const ref = await this.referenceFor(conn, m.test_id, order.pasien);
        const flag = computeFlag(num, ref) || instrumentFlag(r.flag);

        const [[existing]] = await conn.query(
          'SELECT id, nilai, status FROM hasil WHERE order_id=? AND test_id=? FOR UPDATE',
          [order.order_id, m.test_id]
        );
        if (existing && ['VERIFIKASI', 'VALIDASI'].includes(existing.status)) {
          summary.skipped.push({ code, reason: `sudah ${existing.status.toLowerCase()}, tidak ditimpa` });
          continue;
        }

        const values = {
          nilai: String(display).slice(0, 100),
          nilai_numerik: num,
          satuan: test.satuan || r.units || null,
          rujukan_teks: ref?.teks_rujukan || r.refRange || null,
          flag,
          spesimen_id: order.spesimen_id,
        };

        if (existing) {
          await conn.query(
            `UPDATE hasil SET nilai=?, nilai_numerik=?, satuan=?, rujukan_teks=?, flag=?, spesimen_id=COALESCE(?, spesimen_id),
                    sumber='ALAT', alat_id=?, status='DRAFT', input_by=?, input_at=NOW() WHERE id=?`,
            [values.nilai, values.nilai_numerik, values.satuan, values.rujukan_teks, values.flag, values.spesimen_id,
              alat.id, this.systemUserId, existing.id]
          );
          if (existing.nilai != null && existing.nilai !== values.nilai) {
            await conn.query(
              `INSERT INTO hasil_riwayat (hasil_id, nilai_lama, nilai_baru, status_lama, status_baru, alasan, user_id)
               VALUES (?,?,?,?, 'DRAFT', ?, ?)`,
              [existing.id, existing.nilai, values.nilai, existing.status, `Hasil ulang dari alat ${alat.nama}`, this.systemUserId]
            );
          }
        } else {
          await conn.query(
            `INSERT INTO hasil (order_id, order_item_id, test_id, spesimen_id, nilai, nilai_numerik, satuan, rujukan_teks, flag,
                                sumber, alat_id, status, input_by, input_at)
             VALUES (?,?,?,?,?,?,?,?,?, 'ALAT', ?, 'DRAFT', ?, NOW())`,
            [order.order_id, itemId, m.test_id, values.spesimen_id, values.nilai, values.nilai_numerik, values.satuan,
              values.rujukan_teks, values.flag, alat.id, this.systemUserId]
          );
        }
        summary.saved.push({ code, testId: m.test_id, nilai: values.nilai, flag });
      }

      if (summary.saved.length) {
        await conn.query(
          `UPDATE lab_order SET status='PROSES' WHERE id=? AND status IN ('ORDER','SAMPLING','DITERIMA')`,
          [order.order_id]
        );
      }
      await conn.commit();
      return summary;
    } catch (e) {
      await conn.rollback().catch(() => {});
      throw e;
    } finally {
      conn.release();
    }
  }

  // Proses satu pesan hasil (ASTM atau HL7 yang sudah di-parse).
  async processResults(alat, parsed, rawText, messageId) {
    const specs = parsed.specimens.filter((s) => s.results.length);
    const firstBarcode = specs[0]?.barcode || parsed.specimens[0]?.barcode || null;
    if (!specs.length) {
      await this.setMessageStatus(messageId, 'OK', parsed.queries?.length ? 'query' : 'tanpa hasil', firstBarcode);
      return [];
    }
    const summaries = [];
    for (const s of specs) summaries.push(await this.saveSpecimen(alat, s));

    const unknown = summaries.filter((s) => s.unknown).map((s) => s.barcode || '(kosong)');
    const skipped = summaries.flatMap((s) => s.skipped.map((k) => `${k.code}: ${k.reason}`));
    const status = unknown.length === summaries.length ? 'TIDAK_DIKENAL' : 'OK';
    const note = [unknown.length ? `barcode tidak dikenal: ${unknown.join(', ')}` : '', skipped.join('; ')]
      .filter(Boolean).join(' | ');
    await this.setMessageStatus(messageId, status, note || null, firstBarcode);
    return summaries;
  }

  // Host query: kode tes alat yang harus diperiksa untuk barcode ini.
  async worklistFor(alat, barcode) {
    const conn = await this.pool.getConnection();
    try {
      const order = await this.findOrder(conn, barcode);
      if (!order || order.status === 'BATAL') return { barcode, found: false, codes: [], pasien: null };
      const params = await this.orderedParams(conn, order.order_id);
      if (!params.size) return { barcode, found: false, codes: [], pasien: order.pasien };
      const [rows] = await conn.query(
        `SELECT m.kode_alat FROM alat_test_map m JOIN lab_test t ON t.id=m.test_id
          LEFT JOIN hasil h ON h.order_id=? AND h.test_id=m.test_id
          WHERE m.alat_id=? AND m.test_id IN (?) AND (h.status IS NULL OR h.status IN ('KOSONG','DRAFT'))
          ORDER BY t.urutan_cetak`,
        [order.order_id, alat.id, [...params.keys()]]
      );
      const codes = [...new Set(rows.map((r) => r.kode_alat))];
      return { barcode, found: codes.length > 0, codes, pasien: order.pasien };
    } finally {
      conn.release();
    }
  }
}

module.exports = { LabService };
