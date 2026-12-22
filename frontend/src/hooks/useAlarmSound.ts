import { readonly, ref } from 'vue'

/**
 * Suara alarm nilai kritis dengan Web Audio API (tanpa file audio, jadi tidak ada aset yang bisa hilang).
 * Browser menolak memutar suara sebelum pengguna berinteraksi, jadi suara harus "diaktifkan" lewat klik.
 * Status aktif disimpan di memori modul: berlaku selama tab terbuka, hilang saat dimuat ulang
 * (saat itu browser memang memblokir suara lagi).
 * Satu instance untuk seluruh aplikasi, supaya banner, header, dan modal melihat status yang sama.
 */
type Ctor = typeof AudioContext
const AudioCtx: Ctor | undefined = typeof window !== 'undefined'
  ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext
  : undefined

const aktif = ref(false)
const berbunyi = ref(false)
const didukung = !!AudioCtx
let ctx: AudioContext | null = null
let jeda: ReturnType<typeof setInterval> | undefined

/** Dua nada naik-turun (880 Hz → 660 Hz), berulang tiap 1,6 detik: mudah dibedakan dari bunyi notifikasi biasa. */
function nada(frek: number, mulai: number, lama = 0.2) {
  if (!ctx) return
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'square'
  osc.frequency.value = frek
  gain.gain.setValueAtTime(0.0001, mulai)
  gain.gain.exponentialRampToValueAtTime(0.25, mulai + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, mulai + lama)
  osc.connect(gain).connect(ctx.destination)
  osc.start(mulai)
  osc.stop(mulai + lama + 0.02)
}

function pola() {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime
  nada(880, t); nada(660, t + 0.25); nada(880, t + 0.5); nada(660, t + 0.75)
}

/** Panggil dari klik tombol. Mengembalikan true bila browser mengizinkan suara. */
async function aktifkan(): Promise<boolean> {
  if (!AudioCtx) return false
  ctx ??= new AudioCtx()
  try { await ctx.resume() } catch { /* ditolak browser */ }
  aktif.value = ctx.state === 'running'
  if (aktif.value) nada(660, ctx.currentTime, 0.12) // bunyi pendek sebagai tanda suara aktif
  return aktif.value
}

function mulai() {
  if (berbunyi.value) return
  berbunyi.value = true
  pola()
  jeda = setInterval(pola, 1600)
}

function berhenti() {
  berbunyi.value = false
  clearInterval(jeda)
  jeda = undefined
}

export function useAlarmSound() {
  return { aktif: readonly(aktif), berbunyi: readonly(berbunyi), didukung, aktifkan, mulai, berhenti }
}

/** Untuk test. */
export function _resetAlarmSound() { berhenti(); aktif.value = false; ctx = null }
