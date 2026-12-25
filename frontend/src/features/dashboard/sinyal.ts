import { ref } from 'vue'
import { FITUR_DASHBOARD_BARU } from './flag'

/** Jenis isi banner eskalasi global (AppLayout): satu per butir, dinamai menurut kolom `/hasil/peringatan`-nya. */
export type IsiBanner = 'kritis_terlambat' | 'revisi_belum_disampaikan' | 'layanan_alat_mati' | 'pesan_alat_perlu_tindakan'

/**
 * Bagian Dashboard baru yang sudah menampilkan isi itu (elemennya bertanda `data-isi-banner`), atau null bila belum
 * punya tempat: isi itu tetap tampil di banner, juga di halaman Dashboard. Kesetaraannya diuji di
 * DashboardBaru.test.ts: isi yang disembunyikan dari banner harus benar-benar tampil di dashboard.
 */
export const TEMPAT_DI_DASHBOARD: Record<IsiBanner, string | null> = {
  kritis_terlambat: 'Perlu tindakan sekarang',
  layanan_alat_mati: 'Perlu tindakan sekarang',
  revisi_belum_disampaikan: 'Alur sampel (baris kecil)',
  pesan_alat_perlu_tindakan: 'Alat lab (kolom pesan perlu tindakan)',
}

/**
 * Data Dashboard (`/laporan/dashboard`) berhasil dimuat. Diisi DashboardBaru: true saat query laporan sukses, false
 * saat gagal (termasuk pembaruan berikutnya) dan saat halaman ditutup (keputusan 4, 24-12-2026).
 */
export const laporanDashboardDimuat = ref(false)

/** Butir banner `isi` disembunyikan: hanya di halaman Dashboard baru, saat datanya dimuat, dan bila sudah punya tempat. */
export function sembunyikanDiBanner(isi: IsiBanner, namaRute: unknown, flag: boolean = FITUR_DASHBOARD_BARU): boolean {
  return flag && namaRute === 'dashboard' && laporanDashboardDimuat.value && TEMPAT_DI_DASHBOARD[isi] !== null
}
