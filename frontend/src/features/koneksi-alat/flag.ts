import type { Peran } from '@/api/tipe'

/**
 * Feature flag "Koneksi alat dengan pop-up Menghubungkan" (halaman Alat lab).
 * Mati secara bawaan karena endpoint tes koneksi (`/alat/:id/connection-tests`) dan kolom `kategori_id` belum ada di
 * backend; selama mati, halaman Alat lab tampil seperti sebelumnya (kartu alat, tambah alat lewat Master data).
 * Menyala bila:
 * - mode demo dengan mock (`npm run dev:mock`), atau
 * - variabel build `VITE_FITUR_KONEKSI_ALAT=true`, setelah backend menyediakan endpointnya.
 */
export const FITUR_KONEKSI_ALAT = import.meta.env.MODE === 'mock' || import.meta.env.VITE_FITUR_KONEKSI_ALAT === 'true'

/** Tambah dan ubah alat: sama dengan backend (`POST/PUT /master/alat` hanya ADMIN). */
export const PERAN_UBAH_ALAT: Peran[] = ['ADMIN']
/** Hubungkan dan Uji koneksi. Koordinator ikut lewat warisan peran analis. DOKTER_PK hanya melihat. */
export const PERAN_UJI_KONEKSI: Peran[] = ['ADMIN', 'ANALIS']
