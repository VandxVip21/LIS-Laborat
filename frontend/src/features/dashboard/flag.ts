/**
 * Feature flag tampilan baru halaman Dashboard.
 * Menyala bila:
 * - mode demo dengan mock (`npm run dev:mock`), atau
 * - variabel build `VITE_FITUR_DASHBOARD_BARU=true` (contoh: `VITE_FITUR_DASHBOARD_BARU=true npm run build`).
 * Mati: halaman Dashboard lama dan AppLayout persis seperti sekarang.
 */
export const FITUR_DASHBOARD_BARU = import.meta.env.MODE === 'mock' || import.meta.env.VITE_FITUR_DASHBOARD_BARU === 'true'
