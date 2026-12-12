'use strict';

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const current = () => LEVELS[(process.env.LOG_LEVEL || 'info').toLowerCase()] ?? 2;

function ts() {
  const d = new Date();
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function child(name) {
  const out = (level) => (msg) => {
    if (LEVELS[level] > current()) return;
    const line = `${ts()} ${level.toUpperCase().padEnd(5)} [${name}] ${msg}`;
    (level === 'error' || level === 'warn' ? console.error : console.log)(line);
  };
  return { error: out('error'), warn: out('warn'), info: out('info'), debug: out('debug') };
}

module.exports = { child };
