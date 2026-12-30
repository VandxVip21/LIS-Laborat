/**
 * Pola tabel data bersama (audit tata letak 27-12-2026, T-05/T-06).
 *
 * - Isi sel tidak dipotong elipsis: nama panjang dilipat di spasi, tidak disembunyikan.
 * - Kata tidak dipatah di tengah: tabel diberi kelas `tabel-data` (tokens.css) yang mengganti
 *   `word-break: break-word` bawaan NDataTable.
 * - Kolom pendek (kode, Ya/Tidak, angka, aksi) diberi lebar tetap dari konstanta di bawah; kolom isi panjang
 *   (biasanya Nama) tanpa lebar, mengambil sisa ruang.
 * - Bila layar sempit, tabel bergulir mendatar di dalam wadahnya (`scroll-x` = {@link lebarGulir}),
 *   halaman tidak ikut melebar.
 */
export const LEBAR = {
  /** Ya / Tidak, Aktif, Panel, KSO. */
  yaTidak: 72,
  /** Kode pendek, mis. HGB, D001. */
  kode: 100,
  /** Angka atau jumlah dengan satuan pendek. */
  angka: 100,
  /** Tanggal dan jam, mis. 29-12-2026 08.05. */
  tanggalJam: 150,
  /** Kolom aksi berisi satu tombol kecil "Ubah". */
  aksiUbah: 80,
} as const

/**
 * Lebar minimum tabel untuk `scroll-x` NDataTable: jumlah lebar kolom tetap ditambah lebar minimum
 * tiap kolom melar (kolom tanpa lebar). Di bawah lebar ini tabel bergulir di dalam wadahnya.
 */
export function lebarGulir(lebar: readonly (number | undefined)[], melar = 180): number {
  return lebar.reduce<number>((total, l) => total + (l ?? melar), 0)
}
