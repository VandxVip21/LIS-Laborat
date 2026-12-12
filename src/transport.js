'use strict';
// Jalur fisik ke alat. Semua transport memanggil onSession(session) untuk setiap koneksi:
//   session = { id, write(buf), onData(fn), onClose(fn) }

const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');

function socketSession(socket) {
  const id = `${socket.remoteAddress || '?'}:${socket.remotePort || '?'}`;
  return {
    id,
    write: (b) => { if (!socket.destroyed) socket.write(b); },
    onData: (fn) => socket.on('data', fn),
    onClose: (fn) => socket.on('close', fn),
  };
}

// LIS mendengarkan, alat yang menyambung (paling umum).
function tcpServer({ host = '0.0.0.0', port }, onSession, log) {
  const server = net.createServer((socket) => {
    socket.setKeepAlive(true, 30000);
    socket.on('error', (e) => log.warn(`Koneksi ${socket.remoteAddress} error: ${e.message}`));
    onSession(socketSession(socket));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(port), host, () => {
      server.off('error', reject);
      resolve({
        address: () => server.address(),
        close: () => new Promise((r) => server.close(() => r())),
        _server: server,
      });
    });
  });
}

// LIS yang menyambung ke alat (alat sebagai server). Otomatis menyambung ulang.
function tcpClient({ host, port, retryMs = 5000 }, onSession, log) {
  let socket = null;
  let stopped = false;
  let timer = null;
  const connect = () => {
    if (stopped) return;
    socket = net.connect({ host, port: Number(port) }, () => {
      log.info(`Tersambung ke alat ${host}:${port}`);
      onSession(socketSession(socket));
    });
    socket.setKeepAlive(true, 30000);
    socket.on('error', (e) => log.warn(`Gagal/terputus dari ${host}:${port}: ${e.message}`));
    socket.on('close', () => { if (!stopped) timer = setTimeout(connect, retryMs); });
  };
  connect();
  return Promise.resolve({
    address: () => ({ host, port }),
    close: async () => { stopped = true; clearTimeout(timer); socket?.destroy(); },
  });
}

// Port serial RS-232 / USB-serial. Format kolom alat.port: "COM3" atau "/dev/ttyUSB0@9600".
function serial({ port }, onSession, log) {
  let SerialPort;
  try { ({ SerialPort } = require('serialport')); } catch {
    throw new Error('Paket "serialport" belum terpasang. Jalankan: npm install serialport');
  }
  const [devPath, baud] = String(port).split('@');
  const sp = new SerialPort({ path: devPath, baudRate: Number(baud || process.env.SERIAL_BAUD || 9600) });
  sp.on('open', () => {
    log.info(`Port serial ${devPath} terbuka (${sp.baudRate} baud)`);
    onSession({ id: devPath, write: (b) => sp.write(b), onData: (fn) => sp.on('data', fn), onClose: (fn) => sp.on('close', fn) });
  });
  sp.on('error', (e) => log.error(`Port serial ${devPath}: ${e.message}`));
  return Promise.resolve({ address: () => devPath, close: () => new Promise((r) => sp.close(() => r())) });
}

// Alat yang menaruh file hasil di folder bersama. Kolom alat.host = path folder.
// File diproses lalu dipindah ke subfolder "terproses" (atau "gagal").
function folder({ host, pollMs = 3000 }, onFile, log) {
  const dir = host;
  const done = path.join(dir, 'terproses');
  const bad = path.join(dir, 'gagal');
  for (const d of [done, bad]) fs.mkdirSync(d, { recursive: true });
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (!fs.statSync(full).isFile()) continue;
        try {
          await onFile(fs.readFileSync(full, 'latin1'), name);
          fs.renameSync(full, path.join(done, `${Date.now()}_${name}`));
        } catch (e) {
          log.error(`File ${name}: ${e.message}`);
          fs.renameSync(full, path.join(bad, `${Date.now()}_${name}`));
        }
      }
    } finally { busy = false; }
  };
  const timer = setInterval(tick, pollMs);
  tick();
  return Promise.resolve({ address: () => dir, close: async () => clearInterval(timer) });
}

module.exports = { tcpServer, tcpClient, serial, folder };
