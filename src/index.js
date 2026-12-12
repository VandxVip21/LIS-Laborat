'use strict';
// Service interfacing LIS: membaca daftar alat aktif dari tabel `alat`,
// lalu membuka koneksi ke masing-masing alat.

try { require('dotenv').config(); } catch { /* .env opsional */ }
const mysql = require('mysql2/promise');
const { LabService } = require('./services/labService');
const { startConnector } = require('./connector');
const { child } = require('./logger');

const log = child('main');

function createPool() {
  return mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'lis',
    socketPath: process.env.DB_SOCKET || undefined,
    connectionLimit: Number(process.env.DB_POOL || 10),
    dateStrings: ['DATE'],
    timezone: 'local',
  });
}

async function resolveSystemUser(pool) {
  if (process.env.SYSTEM_USER_ID) return Number(process.env.SYSTEM_USER_ID);
  const username = process.env.INTERFACE_USERNAME || 'interface';
  const [[u]] = await pool.query('SELECT id FROM users WHERE username=?', [username]);
  if (!u) throw new Error(`User "${username}" tidak ada. Jalankan sql/01_alat_dan_user_interface.sql atau isi SYSTEM_USER_ID di .env`);
  return u.id;
}

async function loadAlat(pool) {
  const ids = (process.env.ALAT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean).map(Number);
  const [rows] = await pool.query(
    `SELECT * FROM alat WHERE aktif=1 ${ids.length ? 'AND id IN (?)' : ''} ORDER BY id`,
    ids.length ? [ids] : []
  );
  return rows;
}

async function start({ pool = createPool() } = {}) {
  await pool.query('SELECT 1');
  const systemUserId = await resolveSystemUser(pool);
  const lab = new LabService(pool, { systemUserId, log });
  const alatList = await loadAlat(pool);
  if (!alatList.length) log.warn('Tidak ada alat aktif di tabel `alat`.');

  const running = [];
  for (const alat of alatList) {
    try {
      running.push(await startConnector(alat, lab));
    } catch (e) {
      log.error(`Alat ${alat.nama} gagal dijalankan: ${e.message}`);
    }
  }
  log.info(`${running.length} dari ${alatList.length} alat berjalan`);

  return {
    pool,
    lab,
    running,
    stop: async () => {
      for (const r of running) await r.close().catch(() => {});
      await pool.end().catch(() => {});
    },
  };
}

if (require.main === module) {
  start()
    .then((svc) => {
      const shutdown = async () => { log.info('Menghentikan service…'); await svc.stop(); process.exit(0); };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((e) => { log.error(e.message); process.exit(1); });
}

module.exports = { start, createPool };
