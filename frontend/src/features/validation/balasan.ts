import type { ReplyCommand } from '@/api/types'

/**
 * Format balasan WhatsApp dokter. Pembacaan balasan dilakukan backend; frontend hanya menyusun teks awal untuk
 * tombol wa.me dan menampilkan perintah yang terbaca.
 *
 *   SETUJU A7K2 [catatan]   → disetujui (catatan opsional)
 *   ULANG A7K2 <alasan>     → minta pemeriksaan ulang (alasan wajib)
 *   CATATAN A7K2 <teks>     → tambah catatan tanpa mengubah status
 *   TERIMA A7K2             → konfirmasi sudah menerima (menghentikan eskalasi)
 * Huruf besar/kecil bebas. Bila dokter membalas langsung pesan notifikasi, kode boleh tidak ditulis.
 */
export type PerintahKirim = Exclude<ReplyCommand, 'unrecognized'>

export const KATA_PERINTAH: Record<PerintahKirim, string> = {
  approve: 'SETUJU', rerun: 'ULANG', note: 'CATATAN', ack: 'TERIMA',
}

/** Nama perintah yang terbaca, untuk layar lab dan riwayat. */
export const NAMA_PERINTAH: Record<ReplyCommand, string> = {
  approve: 'SETUJU', rerun: 'ULANG', note: 'CATATAN', ack: 'TERIMA', unrecognized: 'Tidak dikenali',
}

export const FORMAT_BALASAN: { perintah: PerintahKirim; contoh: (kode: string) => string; arti: string }[] = [
  { perintah: 'approve', contoh: (k) => `SETUJU ${k}`, arti: 'setujui hasil; boleh ditambah catatan' },
  { perintah: 'rerun', contoh: (k) => `ULANG ${k} <alasan>`, arti: 'minta pemeriksaan ulang; alasan wajib' },
  { perintah: 'note', contoh: (k) => `CATATAN ${k} <teks>`, arti: 'tambah catatan tanpa mengubah status' },
  { perintah: 'ack', contoh: (k) => `TERIMA ${k}`, arti: 'konfirmasi sudah menerima' },
]

/** Teks awal pesan, diakhiri spasi supaya dokter langsung menambah catatan atau alasan. */
export const teksBalasan = (perintah: PerintahKirim, kode: string) => `${KATA_PERINTAH[perintah]} ${kode.trim()} `

/**
 * Tautan wa.me ke nomor LIS dengan teks terisi. wa.me hanya menerima angka (kode negara tanpa "+"), jadi semua
 * karakter lain dibuang. Teks di-encode penuh, termasuk spasi di akhir.
 */
export function tautanWa(nomor: string, teks: string): string {
  return `https://wa.me/${nomor.replace(/\D/g, '')}?text=${encodeURIComponent(teks)}`
}
