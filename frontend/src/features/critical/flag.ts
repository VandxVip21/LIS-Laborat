import type { Peran } from '@/api/tipe'

/**
 * Feature flag fitur "Nilai kritis dan validasi online dokter via WhatsApp".
 * Mati secara bawaan karena endpoint /critical-cases dan /validation-* belum ada di backend; selama mati,
 * dialog "Lapor nilai kritis" lama di halaman Hasil tetap satu-satunya jalur.
 * Menyala bila:
 * - mode demo dengan mock (`npm run dev:mock`), atau
 * - variabel build `VITE_FITUR_KRITIS_WA=true`, setelah backend menyediakan endpointnya
 *   (contoh: `VITE_FITUR_KRITIS_WA=true npm run build`).
 */
export const FITUR_KRITIS_WA = import.meta.env.MODE === 'mock' || import.meta.env.VITE_FITUR_KRITIS_WA === 'true'

/** Modal yang memblokir layar dan suara alarm: hanya analis (koordinator ikut lewat warisan peran). */
export const PERAN_ALARM: Peran[] = ['ANALIS']
/** Banner/lencana tanpa suara dan tanpa modal. */
export const PERAN_PANTAU: Peran[] = ['ADMIN', 'DOKTER_PK']
/**
 * Boleh "Tangani" dan mengisi laporan dari halaman Nilai kritis tanpa alarm (keputusan 21-12-2026): Dokter PK.
 * Analis/koordinator tetap lewat modal alarm. Admin hanya memantau.
 */
export const PERAN_LAPOR_DARI_DAFTAR: Peran[] = ['DOKTER_PK']
/** Semua yang boleh membuka daftar "Nilai kritis hari ini". */
export const PERAN_DAFTAR: Peran[] = [...PERAN_ALARM, ...PERAN_PANTAU]
