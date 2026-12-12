'use strict';
// ASTM E1381 / CLSI LIS1-A: lapisan link (ENQ/ACK, frame STX..ETX, checksum, EOT).
// Dipakai dua arah: LIS sebagai penerima hasil, dan LIS sebagai pengirim (balasan host query).
// Juga mendeteksi otomatis alat yang mengirim record ASTM "mentah" tanpa framing (langsung "H|...").

const { EventEmitter } = require('node:events');

const C = { ENQ: 0x05, ACK: 0x06, NAK: 0x15, EOT: 0x04, STX: 0x02, ETX: 0x03, ETB: 0x17, CR: 0x0d, LF: 0x0a };

function checksum(body) {
  let sum = 0;
  for (const b of Buffer.from(body, 'latin1')) sum = (sum + b) & 0xff;
  return sum.toString(16).toUpperCase().padStart(2, '0');
}

// Pecah pesan (record dipisah CR) menjadi frame. Setiap record mulai di frame baru,
// record panjang dipecah dengan ETB, frame terakhir record ditutup ETX.
function buildFrames(text, maxLen = 240) {
  const records = text.split(/\r\n|\r|\n/).filter(Boolean).map((r) => r + '\r');
  const frames = [];
  let fn = 1;
  for (const rec of records) {
    for (let i = 0; i < rec.length; i += maxLen) {
      const chunk = rec.slice(i, i + maxLen);
      const last = i + maxLen >= rec.length;
      const body = `${fn}${chunk}${String.fromCharCode(last ? C.ETX : C.ETB)}`;
      frames.push(Buffer.from(`\x02${body}${checksum(body)}\r\n`, 'latin1'));
      fn = (fn + 1) % 8;
    }
  }
  return frames;
}

class AstmLink extends EventEmitter {
  constructor(write, { timeoutMs = 15000, idleResetMs = 30000 } = {}) {
    super();
    this.write = write;
    this.timeoutMs = timeoutMs;
    this.idleResetMs = idleResetMs;
    this.state = 'idle';     // idle | receiving | raw | sending
    this.mode = 'framed';    // framed | raw (diketahui dari cara alat mengirim)
    this.frame = null;
    this.text = '';
    this.raw = '';
    this.lastFn = null;
    this.waiter = null;
    this.queue = Promise.resolve();
    this.idleTimer = null;
  }

  _out(b) { this.write(typeof b === 'number' ? Buffer.from([b]) : b); }

  _reset() {
    this.state = 'idle';
    this.frame = null;
    this.text = '';
    this.raw = '';
    this.lastFn = null;
    clearTimeout(this.idleTimer);
  }

  _touch() {
    clearTimeout(this.idleTimer);
    if (this.state === 'receiving' || this.state === 'raw') {
      this.idleTimer = setTimeout(() => {
        this.emit('warn', 'Tidak ada data dari alat terlalu lama, penerimaan direset');
        this._reset();
      }, this.idleResetMs);
      if (this.idleTimer.unref) this.idleTimer.unref();
    }
  }

  feed(data) {
    for (const b of data) this._byte(b);
    this._touch();
  }

  _byte(b) {
    switch (this.state) {
      case 'sending':
        if (this.waiter && (b === C.ACK || b === C.NAK || b === C.EOT || b === C.ENQ)) {
          const w = this.waiter;
          this.waiter = null;
          w(b);
        }
        return;

      case 'idle':
        if (b === C.ENQ) {
          this.state = 'receiving';
          this.mode = 'framed';
          this.text = '';
          this.lastFn = null;
          this._out(C.ACK);
        } else if (b === 0x48 /* 'H' */) {
          this.state = 'raw';
          this.mode = 'raw';
          this.raw = 'H';
        }
        return;

      case 'receiving':
        if (this.frame) {
          this.frame.push(b);
          if (b === C.LF) this._frameDone();
          else if (this.frame.length > 1100) { this.frame = null; this._out(C.NAK); }
          return;
        }
        if (b === C.STX) this.frame = [b];
        else if (b === C.EOT) this._messageDone(this.text);
        else if (b === C.ENQ) { this.text = ''; this.lastFn = null; this._out(C.ACK); }
        return;

      case 'raw':
        this.raw += String.fromCharCode(b);
        if (b === C.CR || b === C.LF) {
          const lines = this.raw.split(/\r\n|\r|\n/).filter(Boolean);
          if (/^L\|/.test(lines[lines.length - 1] || '')) this._messageDone(lines.join('\r') + '\r');
        }
        return;
    }
  }

  _frameDone() {
    const f = Buffer.from(this.frame);
    this.frame = null;
    const endIdx = f.length - 5; // ... ETX|ETB C1 C2 CR LF
    const end = f[endIdx];
    if (f.length < 7 || (end !== C.ETX && end !== C.ETB)) { this._out(C.NAK); return; }
    const body = f.subarray(1, endIdx + 1).toString('latin1');
    const cs = f.subarray(endIdx + 1, endIdx + 3).toString('latin1').toUpperCase();
    if (checksum(body) !== cs) {
      this.emit('warn', `Checksum frame salah (diterima ${cs}, dihitung ${checksum(body)}), minta kirim ulang`);
      this._out(C.NAK);
      return;
    }
    const fn = body[0];
    if (fn === this.lastFn) { this._out(C.ACK); return; } // frame dikirim ulang, abaikan isinya
    this.lastFn = fn;
    this.text += body.slice(1, -1);
    this._out(C.ACK);
  }

  _messageDone(text) {
    this._reset();
    if (text) this.emit('message', text);
  }

  // Kirim pesan ASTM ke alat (dipakai untuk balasan host query / worklist).
  send(text) {
    const job = this.queue.then(() => this._send(text));
    this.queue = job.catch(() => {});
    return job;
  }

  async _waitIdle() {
    const until = Date.now() + this.idleResetMs + 1000;
    while (this.state !== 'idle' && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
    if (this.state !== 'idle') this._reset();
  }

  _await() {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.waiter = null; reject(new Error('Timeout menunggu balasan alat')); }, this.timeoutMs);
      this.waiter = (b) => { clearTimeout(t); resolve(b); };
    });
  }

  async _send(text) {
    await this._waitIdle();
    if (this.mode === 'raw') {
      this._out(Buffer.from(text.replace(/\r\n|\n/g, '\r'), 'latin1'));
      return;
    }
    this.state = 'sending';
    try {
      this._out(C.ENQ);
      const r = await this._await();
      if (r !== C.ACK) throw new Error(r === C.ENQ ? 'Alat juga sedang mengirim (kontensi ENQ)' : 'Alat menolak ENQ (NAK)');
      for (const frame of buildFrames(text)) {
        let done = false;
        for (let i = 0; i < 6 && !done; i++) {
          this._out(frame);
          const a = await this._await();
          if (a === C.ACK || a === C.EOT) done = true;
        }
        if (!done) throw new Error('Frame ditolak alat 6 kali');
      }
    } finally {
      this.waiter = null;
      this._out(C.EOT);
      this.state = 'idle';
    }
  }
}

module.exports = { AstmLink, buildFrames, checksum, C };
