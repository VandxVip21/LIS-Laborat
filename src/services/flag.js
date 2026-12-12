'use strict';

// "12.4", "3,10", "<0.1", ">= 500" -> angka; selain itu null (hasil teks).
function parseNumber(v) {
  const m = String(v ?? '').trim().match(/^([<>]=?)?\s*(-?\d+(?:[.,]\d+)?)$/);
  return m ? { num: Number(m[2].replace(',', '.')), prefix: m[1] || '' } : null;
}

// Flag dari nilai rujukan LIS (batas kritis didahulukan).
function computeFlag(num, ref) {
  if (num == null || !Number.isFinite(num) || !ref) return null;
  const n = (v) => (v == null ? null : Number(v));
  const kmin = n(ref.kritis_min), kmax = n(ref.kritis_max), min = n(ref.nilai_min), max = n(ref.nilai_max);
  if (kmin != null && num < kmin) return 'LL';
  if (kmax != null && num > kmax) return 'HH';
  if (min != null && num < min) return 'L';
  if (max != null && num > max) return 'H';
  return 'N';
}

// Flag bawaan alat, dipakai bila LIS tidak punya nilai rujukan untuk parameter itu.
function instrumentFlag(f) {
  const v = String(f || '').toUpperCase().split(/[\\^~]/)[0].trim();
  return { N: 'N', L: 'L', H: 'H', LL: 'LL', HH: 'HH', '<': 'L', '>': 'H', A: 'A', AA: 'A' }[v] || null;
}

module.exports = { parseNumber, computeFlag, instrumentFlag };
