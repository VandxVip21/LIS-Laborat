import type { ConnectionTest, InstrumentInput, TestErrorCode } from '@/api/instruments'

/**
 * Logika tampilan pop-up "Menghubungkan" (tanpa Vue): teks langkah, status tiap langkah, jenis hasil, dan daftar
 * periksa per kode galat. Diuji terpisah di popupKoneksi.test.ts.
 */
/** Alat yang diuji di pop-up, dengan isian terakhirnya (untuk teks langkah dan "Ubah pengaturan"). */
export interface TargetUji { id: number; input: InstrumentInput }

export type StatusLangkah = 'menunggu' | 'berjalan' | 'selesai' | 'gagal' | 'dibatalkan'
export type Tampilan = 'memulai' | 'berjalan' | 'berhasil' | 'siap' | 'gagal' | 'dibatalkan'

export const TEKS_STATUS: Record<StatusLangkah, string> = {
  menunggu: 'Menunggu', berjalan: 'Sedang berjalan', selesai: 'Selesai', gagal: 'Gagal', dibatalkan: 'Dibatalkan',
}

/** Teks langkah 1 menurut jenis koneksi. */
export function teksLangkahPertama(i: Pick<InstrumentInput, 'connection'>): string {
  const c = i.connection
  switch (c.type) {
    case 'tcp_client': return `Menyambungkan koneksi ke ${c.host ?? '?'}:${c.port ?? '?'}`
    case 'tcp_server': return `Menunggu alat menyambung ke port ${c.port ?? '?'}`
    case 'serial': return `Membuka port ${c.serial_port ?? '?'} (${c.baud ?? 9600})`
  }
}

export function teksLangkah(i: Pick<InstrumentInput, 'connection'>): [string, string, string] {
  return [teksLangkahPertama(i), 'Tersambung', 'Menyimpan pengaturan']
}

/** Tes sudah melewati "Tersambung"? Dipakai untuk menentukan langkah mana yang gagal/dibatalkan. */
const sudahTersambung = (t: ConnectionTest) => t.connected_at !== null || t.latency_ms !== null

export function statusLangkah(t: ConnectionTest | null): [StatusLangkah, StatusLangkah, StatusLangkah] {
  if (!t) return ['berjalan', 'menunggu', 'menunggu']
  switch (t.stage) {
    case 'connecting': return ['berjalan', 'menunggu', 'menunggu']
    case 'connected': return ['selesai', 'selesai', 'menunggu']
    case 'saving': return ['selesai', 'selesai', 'berjalan']
    case 'done': return ['selesai', 'selesai', 'selesai']
    // Siap menerima: port terbuka (langkah 1) dan konektor berjalan dengan setelan baru (langkah 3); alat belum menyambung.
    case 'ready': return ['selesai', 'menunggu', 'selesai']
    case 'failed': return sudahTersambung(t) ? ['selesai', 'selesai', 'gagal'] : ['gagal', 'menunggu', 'menunggu']
    case 'cancelled': return sudahTersambung(t) ? ['selesai', 'selesai', 'dibatalkan'] : ['dibatalkan', 'menunggu', 'menunggu']
  }
}

export function tampilanDari(t: ConnectionTest | null, memulai = false): Tampilan {
  if (!t) return memulai ? 'memulai' : 'berjalan'
  switch (t.stage) {
    case 'done': return 'berhasil'
    case 'ready': return 'siap'
    case 'failed': return 'gagal'
    case 'cancelled': return 'dibatalkan'
    default: return 'berjalan'
  }
}

export interface PanduanGalat {
  judul: string
  /**
   * Penjelasan untuk petugas lab dalam bahasa sederhana: apa artinya dan penyebab yang biasa. Sengaja berbeda dari
   * alasan backend (`error_message`), yang tampil kecil di bawahnya sebagai "Detail teknis".
   */
  ringkas: string
  periksa: string[]
  /** false: tombol "Coba lagi" tidak ditampilkan (mis. layanan mati: mencoba lagi tidak menolong). */
  cobaLagi: boolean
}

/** Judul, penjelasan singkat, dan daftar periksa per kode galat. */
export function panduanGalat(kode: TestErrorCode | null, i: Pick<InstrumentInput, 'connection'>): PanduanGalat {
  const c = i.connection
  const serial = c.type === 'serial'
  switch (kode) {
    case 'timeout':
      return {
        judul: 'Alat tidak merespons',
        ringkas: 'Alat tidak menjawab. Biasanya alat sedang mati, kabelnya lepas, atau pengaturan di alat belum sama dengan di LIS.',
        periksa: serial
          ? ['Alat menyala dan fitur komunikasi host/LIS di alat aktif.',
            `Kabel serial terpasang kuat di alat dan di server (port ${c.serial_port ?? ''}).`,
            `Baud dan data/paritas/stop di alat sama dengan isian (${c.baud ?? ''} ${c.framing ?? ''}).`,
            'Protokol di alat sama dengan isian (ASTM atau HL7).']
          : ['Alat menyala dan fitur komunikasi host/LIS di alat aktif.',
            'Kabel LAN terpasang dan lampu port jaringan di alat menyala.',
            `IP dan port di menu alat sama dengan isian (${c.host ?? ''}:${c.port ?? ''}).`,
            'Protokol di alat sama dengan isian (ASTM atau HL7).'],
        cobaLagi: true,
      }
    case 'connection_refused':
      return {
        judul: 'Sambungan ditolak alat',
        ringkas: 'Alat ditemukan di jaringan, tetapi menolak disambungkan. Biasanya fitur kirim hasil ke LIS di alat belum aktif, atau nomor port-nya berbeda.',
        periksa: ['Nomor port sama dengan port host/LIS di menu alat.', 'Fitur komunikasi host/LIS di alat sudah diaktifkan.',
          'Alat tidak sedang tersambung ke komputer atau program lain.'],
        cobaLagi: true,
      }
    case 'host_unreachable':
      return {
        judul: 'Alamat alat tidak terjangkau',
        ringkas: 'LIS tidak bisa menemukan alat di jaringan. Biasanya alamat IP salah, atau alat tidak berada di jaringan yang sama dengan server LIS.',
        periksa: [`Alamat IP alat benar (${c.host ?? ''}). Lihat di menu jaringan pada alat.`,
          'Alat dan server LIS berada di jaringan yang sama, atau ada rute di antaranya.',
          'Minta tim IT memeriksa ping dari server LIS ke alat dan aturan firewall.'],
        cobaLagi: true,
      }
    case 'port_in_use':
      return {
        judul: 'Port sudah dipakai',
        ringkas: `Nomor port ${c.port ?? ''} sudah dipakai program lain di server LIS, jadi alat belum bisa menyambung lewat nomor itu. Pilih nomor port lain.`,
        periksa: ['Pilih nomor port lain lewat "Ubah pengaturan", lalu samakan di menu alat.',
          'Pastikan alat lain di daftar tidak memakai port yang sama.',
          'Minta admin server memeriksa program lain yang memakai port ini.'],
        cobaLagi: true,
      }
    case 'serial_port_not_found':
      return {
        judul: 'Port serial tidak ditemukan',
        ringkas: 'Kabel alat tidak terdeteksi di server LIS. Biasanya kabelnya belum tercolok, atau nama port-nya berubah.',
        periksa: ['Kabel serial atau USB-serial tercolok ke server LIS.',
          `Nama port benar (sekarang ${c.serial_port ?? '-'}). Di Linux biasanya /dev/ttyUSB0 atau /dev/ttyS0, di Windows COM1, COM2, dan seterusnya.`,
          'Setelah kabel USB dicabut dan dipasang lagi, nama port bisa berubah.'],
        cobaLagi: true,
      }
    case 'serial_permission_denied':
      return {
        judul: 'Izin membuka port serial ditolak',
        ringkas: 'Kabel alat terdeteksi, tetapi LIS belum diberi izin memakainya. Admin server perlu memberi izin.',
        periksa: ['Minta admin server memberi izin port serial ke pengguna layanan LIS (di Linux: grup dialout).',
          'Port tidak sedang dibuka program lain.'],
        cobaLagi: true,
      }
    case 'service_not_running':
      return {
        judul: 'Layanan interfacing tidak berjalan',
        ringkas: 'Program penghubung alat di server LIS sedang mati, jadi alat belum bisa diuji. Admin server perlu menyalakannya.',
        periksa: ['Minta admin server menyalakan layanan: systemctl start lis-alat (atau lis alat jalankan).',
          'Setelah layanan berjalan, tekan Hubungkan lagi di daftar alat.'],
        cobaLagi: false,
      }
    default:
      return {
        judul: 'Gagal terhubung',
        ringkas: 'Terjadi masalah yang tidak dikenali saat menghubungkan alat. Coba sekali lagi; bila terulang, hubungi admin server.',
        periksa: ['Coba lagi sekali.', 'Bila berulang, catat waktunya dan hubungi admin server untuk memeriksa log layanan.'],
        cobaLagi: true,
      }
  }
}

/** Kalimat untuk pembaca layar saat langkah berubah. */
export function pengumuman(t: ConnectionTest | null, langkah: [string, string, string]): string {
  const s = statusLangkah(t)
  const aktif = s.findIndex((x) => x === 'berjalan')
  if (aktif >= 0) return `Langkah ${aktif + 1} dari 3: ${langkah[aktif]}.`
  if (t?.stage === 'connected') return 'Langkah 2 dari 3: Tersambung.'
  return ''
}
