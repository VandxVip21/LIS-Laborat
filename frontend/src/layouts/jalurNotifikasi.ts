import type { Component, InjectionKey, Ref } from 'vue'
import type { IsiBanner } from '@/features/dashboard/sinyal'

/**
 * Jalur notifikasi global: satu baris chip di atas judul setiap halaman (audit tata letak T-01, 27-12-2026).
 * Menggantikan dua banner yang dulu disusun terpisah (eskalasi AppLayout dan banner AlarmProvider) dan bertumpuk
 * 2–3 baris. Chip menampilkan teks ringkas; kalimat lengkapnya tetap ada untuk pembaca layar, di `title`, dan di
 * daftar "+N lainnya".
 */
export type Nada = 'kritis' | 'waspada'

/** Halaman yang dituju chip. Bentuknya sengaja sempit (nama + query string) supaya bisa dibandingkan dengan rute. */
export interface TujuanRute { name: string; query?: Record<string, string> }

export interface ButirNotifikasi {
  /** Unik di seluruh jalur; dipakai sebagai key dan `data-kunci`. */
  kunci: string
  /** Teks chip, pendek (mis. "Nilai kritis terlambat (2)"). */
  ringkas: string
  /** Kalimat lengkap, sama dengan teks banner sebelum perbaikan ini. */
  kalimat: string
  nada: Nada
  /** Tautan. Chip disembunyikan di halaman tujuannya sendiri, karena isinya sudah tampil di sana. */
  ke?: TujuanRute
  /** Tombol (mis. lanjutkan laporan, aktifkan suara). Tanpa `ke` dan `aksi`: chip informasi saja. */
  aksi?: () => void
  /** Jenis isi banner `/hasil/peringatan` (atribut `data-isi`), untuk butir dari AppLayout. */
  isi?: IsiBanner
  ikon?: Component
}

/**
 * AlarmProvider (anak AppLayout) menulis chip nilai kritis ke sini; AppLayout menggabungkannya dengan chip
 * peringatannya sendiri dalam satu jalur.
 */
export const KUNCI_NOTIFIKASI_ALARM: InjectionKey<Ref<ButirNotifikasi[]>> = Symbol('notifikasi-alarm')

/** Nilai query yang dipakai halaman bila tidak ditulis di URL: /hasil tanpa ?tahap membuka tab "Perlu diisi". */
const QUERY_BAWAAN: Record<string, Record<string, string>> = { hasil: { tahap: 'isi' } }

/** Rute sekarang adalah halaman tujuan chip ini (nama sama dan semua query tujuan cocok). */
export function diHalamanTujuan(ke: TujuanRute | undefined, rute: { name?: unknown; query: Record<string, unknown> }): boolean {
  if (!ke || rute.name !== ke.name) return false
  return Object.entries(ke.query ?? {}).every(([k, v]) => (rute.query[k] ?? QUERY_BAWAAN[ke.name]?.[k]) === v)
}

/** Kritis lebih dulu (supaya tetap terlihat bila tidak semua muat), urutan asal dipertahankan. */
export function urutkan(butir: ButirNotifikasi[]): ButirNotifikasi[] {
  return [...butir.filter((b) => b.nada === 'kritis'), ...butir.filter((b) => b.nada !== 'kritis')]
}

/**
 * Berapa chip pertama yang muat dalam satu baris selebar `lebar`. Bila tidak semua muat, sisakan tempat untuk
 * tombol "+N lainnya" (`lebarLainnya`). `jarak` = celah antarbutir.
 */
export function jumlahMuat(lebarChip: number[], lebar: number, lebarLainnya: number, jarak: number): number {
  const semua = lebarChip.reduce((a, b) => a + b, 0) + jarak * Math.max(0, lebarChip.length - 1)
  if (semua <= lebar) return lebarChip.length
  let terpakai = lebarLainnya
  let n = 0
  for (const w of lebarChip) {
    if (terpakai + w + jarak > lebar) break
    terpakai += w + jarak
    n += 1
  }
  return n
}
